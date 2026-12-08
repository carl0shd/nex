import { existsSync, readFileSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

type McpServers = Record<string, unknown>;

const SHARED_FILE = "nex-shared-mcp.json";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readJson(file: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    return isObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

const serversIn = (config: Record<string, unknown>): McpServers =>
  isObject(config.mcpServers) ? config.mcpServers : {};

const readServers = (file: string): McpServers => serversIn(readJson(file));

const names = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

export function projectMcpServers(
  path: string,
  mcpJson: Record<string, unknown>,
  configs: readonly Record<string, unknown>[],
): McpServers {
  const entries = configs.flatMap((config) => {
    const projects = isObject(config.projects) ? config.projects : {};
    const entry = projects[path];
    return isObject(entry) ? [entry] : [];
  });
  const local = Object.assign({}, ...entries.map(serversIn)) as McpServers;
  const approved = new Set(entries.flatMap((entry) => names(entry.enabledMcpjsonServers)));
  const all = entries.some((entry) => entry.enableAllProjectMcpServers === true);
  const disabled = new Set(entries.flatMap((entry) => names(entry.disabledMcpjsonServers)));
  const shared = Object.entries(serversIn(mcpJson)).filter(
    ([name]) => (all || approved.has(name)) && !disabled.has(name),
  );
  return { ...Object.fromEntries(shared), ...local };
}

// Claude Code loads a project's own servers only from its cwd, so a conversation about the project
// gets the ones the user already approved there.
export function projectServersFor(path: string, configDir?: string): McpServers {
  const files = [join(homedir(), ".claude.json"), configDir ? join(configDir, ".claude.json") : ""];
  const configs = [...new Set(files.filter(Boolean))].map(readJson);
  return projectMcpServers(path, readJson(join(path, ".mcp.json")), configs);
}

export function missingServers(home: McpServers, account: McpServers): McpServers | null {
  const missing = Object.entries(home).filter(([name]) => !(name in account));
  return missing.length > 0 ? Object.fromEntries(missing) : null;
}

// Claude Code keeps user-scoped MCP servers in ~/.claude.json, which an account's own
// CLAUDE_CONFIG_DIR doesn't read, so they're handed over with --mcp-config.
export function sharedMcpArgs(configDir: string): string[] {
  const homeConfig = join(homedir(), ".claude.json");
  if (!existsSync(homeConfig)) return [];
  const missing = missingServers(
    readServers(homeConfig),
    readServers(join(configDir, ".claude.json")),
  );
  if (!missing) return [];
  const file = join(configDir, SHARED_FILE);
  try {
    writeFileSync(file, JSON.stringify({ mcpServers: missing }, null, 2), { mode: 0o600 });
  } catch {
    return [];
  }
  return ["--mcp-config", file];
}
