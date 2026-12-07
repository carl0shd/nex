import { NO_ATTRIBUTION_RULE } from "@native/agents/attribution";
import { mergeSettings, stableJson, uniqueList } from "@native/agents/merge-settings";
import type { AgentAccount, Project, Session } from "@native/db/types";

export type SpawnSourceId = "nex" | "chat" | "nex-tools" | "environment" | "memory" | "agent";

export interface SpawnContext {
  session: Session;
  project: Project;
  codeProject: Project | null;
  workspaceId: string;
  account: AgentAccount | null;
  agentSessionId: string;
}

export interface SpawnContribution {
  note?: string | null;
  env?: Record<string, string | null>;
  pathDirs?: string[];
  mcpServers?: Record<string, unknown>;
  allow?: string[];
  settings?: Record<string, unknown>;
  pluginDirs?: string[];
  addDirs?: string[];
  args?: string[];
}

export type SpawnSource = (context: SpawnContext) => SpawnContribution | null;

export interface SpawnPlan {
  note: string;
  env: Record<string, string | null>;
  pathDirs: string[];
  mcpServers: Record<string, unknown>;
  allow: string[];
  settings: Record<string, unknown>;
  pluginDirs: string[];
  addDirs: string[];
  args: string[];
  signature: string;
}

export const NOTE_ORDER: readonly SpawnSourceId[] = [
  "nex",
  "chat",
  "nex-tools",
  "environment",
  "memory",
  "agent",
];

const sources = new Map<SpawnSourceId, SpawnSource>();

export function registerSpawnSource(id: SpawnSourceId, source: SpawnSource): () => void {
  sources.set(id, source);
  return () => {
    if (sources.get(id) === source) sources.delete(id);
  };
}

export function mergeSpawn(contributions: readonly SpawnContribution[]): SpawnPlan {
  const notes = contributions.map((item) => item.note?.trim()).filter(Boolean);
  const plan: Omit<SpawnPlan, "signature"> = {
    note: [NO_ATTRIBUTION_RULE, ...notes].join("\n\n"),
    env: Object.assign({}, ...contributions.map((item) => item.env ?? {})),
    pathDirs: uniqueList(contributions.flatMap((item) => item.pathDirs ?? [])),
    mcpServers: Object.assign({}, ...contributions.map((item) => item.mcpServers ?? {})),
    allow: uniqueList(contributions.flatMap((item) => item.allow ?? [])),
    settings: contributions.reduce<Record<string, unknown>>(
      (merged, item) => (item.settings ? mergeSettings(merged, item.settings) : merged),
      {},
    ),
    pluginDirs: uniqueList(contributions.flatMap((item) => item.pluginDirs ?? [])),
    addDirs: uniqueList(contributions.flatMap((item) => item.addDirs ?? [])),
    args: contributions.flatMap((item) => item.args ?? []),
  };
  return { ...plan, signature: stableJson(plan) };
}

export function collectSpawn(context: SpawnContext): SpawnPlan {
  const contributions = NOTE_ORDER.flatMap((id) => {
    const source = sources.get(id);
    if (!source) return [];
    try {
      const contribution = source(context);
      return contribution ? [contribution] : [];
    } catch (error) {
      console.warn(`The ${id} spawn source failed and was skipped:`, error);
      return [];
    }
  });
  return mergeSpawn(contributions);
}

export function spawnEnv(
  base: Readonly<Record<string, string | undefined>>,
  plan: Pick<SpawnPlan, "env" | "pathDirs">,
  configEnv: Record<string, string> = {},
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(base)) if (value !== undefined) env[name] = value;
  Object.assign(env, configEnv);
  for (const [name, value] of Object.entries(plan.env)) {
    if (value === null) delete env[name];
    else env[name] = value;
  }
  if (plan.pathDirs.length > 0) {
    env.PATH = [...plan.pathDirs, env.PATH].filter(Boolean).join(":");
  }
  return env;
}

export interface SpawnArgParts {
  stream: readonly string[];
  flags: readonly string[];
  session: readonly string[];
  mcpConfigs: readonly string[];
  agent: readonly string[];
  extra: readonly string[];
}

export function spawnArgs(plan: SpawnPlan, parts: SpawnArgParts): string[] {
  return [
    ...parts.stream,
    ...parts.flags,
    ...parts.session,
    "--append-system-prompt",
    plan.note,
    ...(parts.mcpConfigs.length > 0 ? ["--mcp-config", ...parts.mcpConfigs] : []),
    ...plan.addDirs.flatMap((dir) => ["--add-dir", dir]),
    ...plan.pluginDirs.flatMap((dir) => ["--plugin-dir", dir]),
    ...parts.agent,
    ...plan.args,
    ...parts.extra,
  ];
}

const SERVER_WILDCARD = /^mcp__([A-Za-z0-9_-]+)__\*$/;
const BASH_PREFIX = /^Bash\(([A-Za-z0-9_-]+) \*\)$/;
const SHELL_CHAINING = /[;&|<>]/;
const SUBSTITUTION = /`|\$\(/;
const SINGLE_QUOTED = /'[^']*'/g;
const DOUBLE_QUOTED = /"(?:\\.|[^"\\])*"/g;
const QUOTED_HEREDOC = /^(.*?)\s*<<-?\s*'([A-Za-z_]+)'\s*$/;

function commandLine(command: string): string | null {
  const [first = "", ...rest] = command.trim().split("\n");
  if (rest.length === 0) return first;
  const heredoc = QUOTED_HEREDOC.exec(first);
  if (!heredoc) return null;
  const end = rest.findIndex((line) => line.trim() === heredoc[2]);
  return end === rest.length - 1 ? heredoc[1] : null;
}

function allowsCommand(program: string, command: unknown): boolean {
  if (typeof command !== "string") return false;
  const line = commandLine(command);
  if (line === null || !line.startsWith(`${program} `)) return false;
  const unquoted = line.replace(SINGLE_QUOTED, "''");
  return (
    !SUBSTITUTION.test(unquoted) && !SHELL_CHAINING.test(unquoted.replace(DOUBLE_QUOTED, '""'))
  );
}

export function allowedByPlan(
  allow: readonly string[],
  toolName: string,
  input: Record<string, unknown> = {},
): boolean {
  return allow.some((rule) => {
    const server = SERVER_WILDCARD.exec(rule)?.[1];
    if (server !== undefined) return toolName.startsWith(`mcp__${server}__`);
    const program = BASH_PREFIX.exec(rule)?.[1];
    return program !== undefined && toolName === "Bash" && allowsCommand(program, input.command);
  });
}
