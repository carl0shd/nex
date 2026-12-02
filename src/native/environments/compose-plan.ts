import type { EnvServiceDef, ProjectEnvironment } from "@native/db/types";
import { posix } from "path";
import { slugName } from "./definition";
import { envInstance } from "./instance";
import type { MountTarget } from "./task-env-plan";
import { NEX_LABEL, PROJECT_LABEL, SERVICE_LABEL, TASK_LABEL } from "./labels";

export const COMPOSE_PROJECT_LABEL = "com.docker.compose.project";
export const PROJECT_MOUNT = "/nex-project";
export const COMPOSE_SERVICE_LABEL = "com.docker.compose.service";

export interface ComposePort {
  target: number;
  protocol?: string;
}

export interface ComposeVolume {
  type?: string;
  source?: string;
  target?: string;
  read_only?: boolean;
}

export interface ComposeService {
  image?: string;
  labels?: Record<string, string>;
  volumes?: ComposeVolume[];
  build?: unknown;
  ports?: ComposePort[];
  command?: string[] | string | null;
  entrypoint?: string[] | string | null;
  environment?: Record<string, string | null>;
  container_name?: string;
  depends_on?: Record<string, unknown> | string[];
  healthcheck?: { disable?: boolean; test?: unknown };
}

export interface ComposeConfig {
  services: Record<string, ComposeService>;
}

export const composeProject = (slug: string) => `${envInstance().prefix}-${slug}`;
export const composeContainer = (slug: string, service: string) =>
  `${composeProject(slug)}-${service}-1`;

const COMPOSE_FILE = /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/;

export function composeFiles(env: ProjectEnvironment): string[] {
  if (env.compose?.files.length) return env.compose.files;
  const file = env.detectedFrom.find((path) => COMPOSE_FILE.test(path));
  return file ? [file] : [];
}

const PROXY_IMAGE = /(^|\/)(traefik|caddy|nginx-proxy|haproxy)(:|@|$)/;
const ENTRY_PORTS = [80, 8080, 8000, 3000];

export interface ComposeEntry {
  service: string;
  port: number;
}

export function composeEntry(config: ComposeConfig): ComposeEntry | null {
  for (const [name, service] of Object.entries(config.services)) {
    if (!PROXY_IMAGE.test(service.image ?? "")) continue;
    const targets = (service.ports ?? []).map((port) => port.target);
    const port = ENTRY_PORTS.find((item) => targets.includes(item)) ?? targets[0];
    if (port !== undefined) return { service: name, port };
  }
  return null;
}

const LABEL_PORT = /^traefik\.http\.services\.[^.]+\.loadbalancer\.server\.port$/;
const NOT_WEB = new Set([5432, 3306, 6379, 27017, 11211, 5672, 9092]);

export function servicePorts(service: ComposeService): ComposePort[] {
  const ports = [...(service.ports ?? [])];
  for (const [key, value] of Object.entries(service.labels ?? {})) {
    const target = Number(value);
    if (LABEL_PORT.test(key) && target > 0 && !ports.some((port) => port.target === target)) {
      ports.push({ target });
    }
  }
  return ports;
}

export function webPorts(config: ComposeConfig): Record<string, number> {
  return Object.fromEntries(
    Object.entries(config.services).flatMap(([name, service]) => {
      const port = servicePorts(service).find(
        (item) => item.protocol !== "udp" && !NOT_WEB.has(item.target),
      );
      return port ? [[name, port.target]] : [];
    }),
  );
}

const words = (value: string[] | string | null | undefined): string[] =>
  Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/\s+/).filter(Boolean)
      : [];

const quoted = (value: string) => JSON.stringify(value);

export interface OverrideOptions {
  slug: string;
  worktreePath: string;
  projectKey: string;
  services: readonly EnvServiceDef[];
  edited: boolean;
}

function edits(def: EnvServiceDef | undefined, service: ComposeService, edited: boolean) {
  if (!def || !edited) return { env: {}, command: null };
  const current = service.environment ?? {};
  const env = Object.fromEntries(
    Object.entries(def.env).filter(([key, value]) => current[key] !== value),
  );
  const command = def.command?.trim();
  const changed = command && command !== words(service.command).join(" ") ? command : null;
  return { env, command: changed };
}

export function skippedServices(
  config: ComposeConfig,
  services: readonly EnvServiceDef[],
  edited: boolean,
): string[] {
  if (!edited) return [];
  const listed = new Set(services.map((service) => service.name));
  return Object.entries(config.services)
    .filter(
      ([name, service]) => !listed.has(slugName(name)) && !PROXY_IMAGE.test(service.image ?? ""),
    )
    .map(([name]) => name);
}

function traefikCommand(service: ComposeService, project: string): string[] | null {
  const command = words(service.command);
  if (!/traefik/.test(service.image ?? "")) return null;
  if (!command.some((arg) => arg.startsWith("--providers.docker"))) return null;
  if (command.some((arg) => arg.startsWith("--providers.docker.constraints"))) return null;
  return [
    ...command,
    `--providers.docker.constraints=Label(\`${COMPOSE_PROJECT_LABEL}\`,\`${project}\`)`,
  ];
}

export function composeOverride(config: ComposeConfig, options: OverrideOptions): string {
  const project = composeProject(options.slug);
  const defs = new Map(options.services.map((service) => [service.name, service]));
  const skipped = new Set(skippedServices(config, options.services, options.edited));
  const lines = ["services:"];
  for (const [name, service] of Object.entries(config.services)) {
    lines.push(`  ${quoted(name)}:`);
    if (skipped.has(name)) lines.push("    env_file: !reset []");
    if (service.container_name) lines.push("    container_name: !reset null");
    if (service.build && service.image) lines.push("    image: !reset null");
    lines.push('    restart: "no"');
    const ports = servicePorts(service);
    if (ports.length > 0) {
      lines.push("    ports: !override");
      for (const port of ports) {
        const udp = port.protocol === "udp" ? "/udp" : "";
        lines.push(`      - ${quoted(`127.0.0.1::${port.target}${udp}`)}`);
      }
    }
    const traefik = traefikCommand(service, project);
    const change = edits(defs.get(name), service, options.edited);
    if (traefik) {
      lines.push("    command: !override");
      for (const arg of traefik) lines.push(`      - ${quoted(arg)}`);
    } else if (change.command) {
      lines.push(`    command: ${quoted(change.command)}`);
    }
    const env = Object.entries(change.env);
    if (env.length > 0) {
      lines.push("    environment:");
      for (const [key, value] of env) lines.push(`      ${quoted(key)}: ${quoted(value)}`);
    }
    lines.push("    volumes:", `      - ${quoted(`${options.worktreePath}:${PROJECT_MOUNT}:ro`)}`);
    lines.push("    labels:");
    for (const [key, value] of Object.entries({
      [NEX_LABEL]: envInstance().label,
      [TASK_LABEL]: options.slug,
      [PROJECT_LABEL]: options.projectKey,
      [SERVICE_LABEL]: name,
    })) {
      lines.push(`      ${quoted(key)}: ${quoted(value)}`);
    }
  }
  return `${lines.join("\n")}\n`;
}

export interface ComposeState {
  service: string;
  state: string;
  health: string;
  exitCode: number;
}

function records(output: string): Record<string, unknown>[] {
  const text = output.trim();
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed as Record<string, unknown>[];
    if (parsed && typeof parsed === "object") return [parsed as Record<string, unknown>];
  } catch {}
  return text.split("\n").flatMap((line) => {
    try {
      const parsed: unknown = JSON.parse(line);
      return parsed && typeof parsed === "object" ? [parsed as Record<string, unknown>] : [];
    } catch {
      return [];
    }
  });
}

export const parseComposePs = (output: string): ComposeState[] =>
  records(output).map((raw) => ({
    service: String(raw.Service ?? ""),
    state: String(raw.State ?? "").toLowerCase(),
    health: String(raw.Health ?? "").toLowerCase(),
    exitCode: Number(raw.ExitCode ?? 0) || 0,
  }));

export interface DockerContainer {
  project: string;
  service: string;
  state: string;
  exitCode: number | null;
  name: string;
}

export function parseDockerPs(output: string): DockerContainer[] {
  return output
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const [project = "", service = "", state = "", status = "", name = ""] = line.split("\t");
      const code = /Exited \((-?\d+)\)/.exec(status)?.[1];
      return {
        project,
        service,
        state: state.toLowerCase(),
        exitCode: code === undefined ? null : Number(code),
        name,
      };
    });
}

export const DOCKER_PS_FORMAT = [
  `{{.Label "${COMPOSE_PROJECT_LABEL}"}}`,
  `{{.Label "${COMPOSE_SERVICE_LABEL}"}}`,
  "{{.State}}",
  "{{.Status}}",
  "{{.Names}}",
].join("\t");

const UNITS: Record<string, number> = {
  b: 1,
  kb: 1e3,
  kib: 1024,
  mb: 1e6,
  mib: 1024 ** 2,
  gb: 1e9,
  gib: 1024 ** 3,
};

export function parseStats(output: string): Map<string, number> {
  const memory = new Map<string, number>();
  for (const line of output.split("\n")) {
    const [name, usage] = line.split("\t");
    const match = /^([\d.]+)\s*([a-z]+)/i.exec(usage?.trim() ?? "");
    if (!name || !match) continue;
    memory.set(name.trim(), Number(match[1]) * (UNITS[(match[2] ?? "").toLowerCase()] ?? 1));
  }
  return memory;
}

export function parsePort(output: string): { host: string; port: number } | null {
  const line = output.split("\n").find((item) => /:\d+$/.test(item.trim()));
  const match = /^(.*):(\d+)$/.exec(line?.trim() ?? "");
  if (!match) return null;
  const host = (match[1] ?? "").replace(/^\[|\]$/g, "");
  return {
    host: host === "0.0.0.0" || host === "::" || !host ? "127.0.0.1" : host,
    port: Number(match[2]),
  };
}

export const builtServices = (config: ComposeConfig): string[] =>
  Object.entries(config.services)
    .filter(([, service]) => service.build)
    .map(([name]) => name);

const BUILDKIT_STEPS = new Set(["internal", "auth"]);

export function buildingService(
  line: string,
  builds: readonly string[],
): { service: string; step: string } | null {
  const match = /^#\d+ \[([^\]]+)\] (.+)$/.exec(line.trim());
  if (!match) return null;
  const vertex = match[1] as string;
  const [first = "", ...stage] = vertex.split(/\s+/);
  if (builds.includes(first)) {
    return {
      service: first,
      step: [...(stage.length > 0 ? [stage.join(" ")] : []), match[2]].join(" · "),
    };
  }
  if (builds.length !== 1 || BUILDKIT_STEPS.has(first)) return null;
  return { service: builds[0] as string, step: `${vertex} · ${match[2]}` };
}

export function failedBuild(output: string, builds: readonly string[]): string | null {
  const target = /target ([\w.-]+): failed to solve/.exec(output)?.[1];
  if (target && builds.includes(target)) return target;
  const steps = new Map<string, string>();
  for (const raw of output.split("\n")) {
    const line = raw.trim();
    const id = /^#\d+/.exec(line)?.[0];
    if (!id) continue;
    const step = buildingService(line, builds);
    if (step) steps.set(id, step.service);
    if (line.startsWith(`${id} ERROR`) && steps.has(id)) return steps.get(id) ?? null;
  }
  return null;
}

export const failureReason = (output: string): string => {
  const lines = output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const solve = lines.findLast((line) => /failed to solve/i.test(line));
  const error = lines.findLast((line) => /^(Error|ERROR)\b/.test(line) || /error:/i.test(line));
  return (solve ?? error ?? lines.at(-1) ?? "").replace(/^.*failed to solve:\s*/i, "");
};

export function bindTargets(config: ComposeConfig, worktree: string, slug: string): MountTarget[] {
  const root = worktree.replace(/\/+$/, "");
  return Object.entries(config.services).flatMap(([name, service]) =>
    (service.volumes ?? []).flatMap((volume) => {
      if (volume.type !== "bind" || volume.read_only || !volume.source || !volume.target) return [];
      if (volume.source !== root && !volume.source.startsWith(`${root}/`)) return [];
      const source = posix.relative(root, volume.source);
      return [
        { service: name, container: composeContainer(slug, name), source, target: volume.target },
      ];
    }),
  );
}
