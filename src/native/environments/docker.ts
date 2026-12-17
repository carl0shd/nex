import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { whichBinary } from "@native/which";
import { run, runOk, type EnvLog, type RunOptions } from "./cli";

const BIN_PATHS = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  join(homedir(), ".orbstack", "bin"),
  "/Applications/Docker.app/Contents/Resources/bin",
];
const ENGINE_FRESH_MS = 10_000;
const PING_TIMEOUT_MS = 5_000;
const LEGACY_PROFILE = "nex";
const LEGACY_DELETE_TIMEOUT_MS = 3 * 60_000;

function findBinary(name: string): string | null {
  for (const dir of BIN_PATHS) {
    const path = join(dir, name);
    if (existsSync(path)) return path;
  }
  return whichBinary(name);
}

export const dockerPath = () => findBinary("docker");
const docker = () => dockerPath() ?? "docker";

export interface DockerEngine {
  context: string;
  host: string;
  label: string;
  app: string | null;
  running: boolean;
  version: string | null;
  reachesContainers: boolean;
}

const KNOWN_CONTEXTS: { match: RegExp; label: string; app: string | null }[] = [
  { match: /^orbstack$/, label: "OrbStack", app: "OrbStack" },
  { match: /^desktop-linux$|^docker-desktop$/, label: "Docker Desktop", app: "Docker" },
  { match: /^rancher-desktop$/, label: "Rancher Desktop", app: "Rancher Desktop" },
  { match: /^colima/, label: "Colima", app: null },
  { match: /^podman/, label: "Podman", app: null },
];

const KNOWN_SOCKETS: { path: string; label: string; app: string | null }[] = [
  { path: ".orbstack/run/docker.sock", label: "OrbStack", app: "OrbStack" },
  { path: ".docker/run/docker.sock", label: "Docker Desktop", app: "Docker" },
  { path: ".rd/docker.sock", label: "Rancher Desktop", app: "Rancher Desktop" },
  { path: ".colima/default/docker.sock", label: "Colima", app: null },
];

export function engineLabel(context: string, host: string): { label: string; app: string | null } {
  const known = KNOWN_CONTEXTS.find((item) => item.match.test(context));
  if (known) return { label: known.label, app: known.app };
  const socket = KNOWN_SOCKETS.find((item) => host.endsWith(item.path));
  return socket ? { label: socket.label, app: socket.app } : { label: "Docker", app: null };
}

const baseEnv = (): NodeJS.ProcessEnv => {
  const { DOCKER_CONTEXT: _context, DOCKER_HOST: _host, ...rest } = process.env;
  return { ...rest, PATH: [...BIN_PATHS, rest.PATH ?? ""].filter(Boolean).join(":") };
};

async function currentEndpoint(): Promise<{ context: string; host: string }> {
  if (process.env.DOCKER_HOST) return { context: "env", host: process.env.DOCKER_HOST };
  const result = await run(
    docker(),
    ["context", "inspect", "--format", "{{.Name}}\t{{.Endpoints.docker.Host}}"],
    {
      env: {
        ...baseEnv(),
        ...(process.env.DOCKER_CONTEXT ? { DOCKER_CONTEXT: process.env.DOCKER_CONTEXT } : {}),
      },
    },
  );
  const [context = "", host = ""] = result.stdout.trim().split("\t");
  if (result.code === 0 && host) return { context, host };
  const socket = KNOWN_SOCKETS.find((item) => existsSync(join(homedir(), item.path)));
  return socket
    ? { context: "", host: `unix://${join(homedir(), socket.path)}` }
    : { context: "default", host: "unix:///var/run/docker.sock" };
}

let engine: DockerEngine | null = null;
let checkedAt = 0;
let checking: Promise<DockerEngine | null> | null = null;

async function probeEngine(): Promise<DockerEngine | null> {
  if (!dockerPath()) return null;
  const { context, host } = await currentEndpoint();
  const version = await run(docker(), ["version", "--format", "{{.Server.Version}}"], {
    env: { ...baseEnv(), DOCKER_HOST: host },
    timeoutMs: PING_TIMEOUT_MS,
  });
  const running = version.code === 0 && Boolean(version.stdout.trim());
  return {
    context,
    host,
    ...engineLabel(context, host),
    running,
    version: running ? version.stdout.trim() : null,
    reachesContainers: engineLabel(context, host).label === "OrbStack",
  };
}

export function dockerEngine(fresh = false): Promise<DockerEngine | null> {
  if (!fresh && Date.now() - checkedAt < ENGINE_FRESH_MS) return Promise.resolve(engine);
  checking ??= probeEngine()
    .then((found) => {
      engine = found;
      checkedAt = Date.now();
      return found;
    })
    .finally(() => {
      checking = null;
    });
  return checking;
}

export const knownEngine = () => engine;

export const engineRunning = async () => (await dockerEngine())?.running === true;

export function dockerEnv(): NodeJS.ProcessEnv {
  return engine ? { ...baseEnv(), DOCKER_HOST: engine.host } : baseEnv();
}

export const dockerRun = (args: readonly string[], options: RunOptions = {}) =>
  run(docker(), args, { ...options, env: dockerEnv() });

export const dockerOk = (args: readonly string[], options: RunOptions = {}) =>
  runOk(docker(), args, { ...options, env: dockerEnv() });

export const composeRun = (args: readonly string[], options: RunOptions = {}) =>
  dockerRun(["compose", ...args], options);

const shellQuote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;

export function composeShellCommand(args: readonly string[]): string {
  const host = engine?.host;
  return [...(host ? [`DOCKER_HOST=${shellQuote(host)}`] : []), docker(), "compose", ...args]
    .map((word, index) => (index === 0 && host ? word : shellQuote(word)))
    .join(" ");
}

export async function openEngineApp(): Promise<boolean> {
  const app = (await dockerEngine())?.app ?? null;
  if (!app) return false;
  const result = await run("/usr/bin/open", ["-a", app]);
  checkedAt = 0;
  return result.code === 0;
}

const legacyDir = () => join(homedir(), ".colima", LEGACY_PROFILE);

export const hasLegacyMachine = () => existsSync(legacyDir());

export async function removeLegacyMachine(log: EnvLog): Promise<void> {
  const colima = findBinary("colima");
  if (!colima || !hasLegacyMachine()) return;
  await run(colima, ["delete", LEGACY_PROFILE, "--force"], {
    log,
    timeoutMs: LEGACY_DELETE_TIMEOUT_MS,
  });
}
