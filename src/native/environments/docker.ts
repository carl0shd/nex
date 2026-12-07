import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { whichBinary } from "@native/which";
import { run, runOk, type EnvLog, type RunOptions } from "./cli";

export const COLIMA_PROFILE = "nex";
const BREW_PATHS = ["/opt/homebrew/bin", "/usr/local/bin"];
const COLIMA_START_TIMEOUT_MS = 10 * 60_000;
const COLIMA_STOP_TIMEOUT_MS = 3 * 60_000;
const INSTALL_TIMEOUT_MS = 20 * 60_000;
const COLIMA_DISK_GB = 100;
const BREW_FORMULAS = { colima: "colima", docker: "docker", compose: "docker-compose" } as const;

function findBinary(name: string): string | null {
  for (const dir of BREW_PATHS) {
    const path = join(dir, name);
    if (existsSync(path)) return path;
  }
  return whichBinary(name);
}

export const colimaPath = () => findBinary("colima");
export const dockerPath = () => findBinary("docker");
const standaloneComposePath = () => findBinary("docker-compose");
export const brewPath = () => findBinary("brew");

export const dockerSocket = () => join(homedir(), ".colima", COLIMA_PROFILE, "docker.sock");
export const dockerHost = () => `unix://${dockerSocket()}`;

export function dockerEnv(): NodeJS.ProcessEnv {
  const { DOCKER_CONTEXT: _context, DOCKER_HOST: _host, ...rest } = process.env;
  const path = [...BREW_PATHS, rest.PATH ?? ""].filter(Boolean).join(":");
  return { ...rest, PATH: path, DOCKER_HOST: dockerHost() };
}

const docker = () => dockerPath() ?? "docker";

export const dockerRun = (args: readonly string[], options: RunOptions = {}) =>
  run(docker(), args, { ...options, env: dockerEnv() });

export const dockerOk = (args: readonly string[], options: RunOptions = {}) =>
  runOk(docker(), args, { ...options, env: dockerEnv() });

interface ComposeCommand {
  binary: string;
  prefix: string[];
}

let composeCommand: ComposeCommand | null = null;

async function probeCompose(): Promise<{ command: ComposeCommand | null; works: boolean }> {
  const plugin = await dockerRun(["compose", "version"]);
  if (plugin.code === 0) return { command: { binary: docker(), prefix: ["compose"] }, works: true };
  const standalone = standaloneComposePath();
  if (!standalone) return { command: null, works: false };
  const version = await run(standalone, ["version"]);
  return { command: { binary: standalone, prefix: [] }, works: version.code === 0 };
}

async function compose(): Promise<ComposeCommand> {
  composeCommand ??= (await probeCompose()).command;
  return composeCommand ?? { binary: docker(), prefix: ["compose"] };
}

export async function composeRun(args: readonly string[], options: RunOptions = {}) {
  const { binary, prefix } = await compose();
  return run(binary, [...prefix, ...args], { ...options, env: dockerEnv() });
}

export async function composeOk(args: readonly string[], options: RunOptions = {}) {
  const { binary, prefix } = await compose();
  return runOk(binary, [...prefix, ...args], { ...options, env: dockerEnv() });
}

const shellQuote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;

export function composeShellCommand(args: readonly string[]): string {
  const { binary, prefix } = composeCommand ?? { binary: docker(), prefix: ["compose"] };
  return [`DOCKER_HOST=${shellQuote(dockerHost())}`, binary, ...prefix, ...args]
    .map((word, index) => (index === 0 ? word : shellQuote(word)))
    .join(" ");
}

export const agentComposeCommand = (args: readonly string[]): string =>
  [composeCommand?.prefix.length === 0 ? "docker-compose" : "docker compose", ...args].join(" ");

export const agentDockerEnv = (): Record<string, string | null> => ({
  DOCKER_HOST: dockerHost(),
  DOCKER_CONTEXT: null,
});

export interface DockerTools {
  colima: string | null;
  docker: string | null;
  compose: boolean;
  colimaVersion: string | null;
}

export async function detectTools(): Promise<DockerTools> {
  const colima = colimaPath();
  const dockerBinary = dockerPath();
  const [version, composeProbe] = await Promise.all([
    colima ? run(colima, ["version"]) : null,
    dockerBinary ? probeCompose() : null,
  ]);
  composeCommand = composeProbe?.command ?? null;
  return {
    colima,
    docker: dockerBinary,
    compose: composeProbe?.works ?? false,
    colimaVersion:
      version?.code === 0 ? (/colima version (\S+)/.exec(version.stdout)?.[1] ?? null) : null,
  };
}

export function missingFormulas(tools: DockerTools): string[] {
  return [
    ...(tools.colima ? [] : [BREW_FORMULAS.colima]),
    ...(tools.docker ? [] : [BREW_FORMULAS.docker]),
    ...(tools.compose ? [] : [BREW_FORMULAS.compose]),
  ];
}

export async function installTools(formulas: readonly string[], log: EnvLog): Promise<void> {
  if (formulas.length === 0) return;
  const brew = brewPath();
  if (!brew) {
    throw new Error(
      `Nex needs Homebrew to install ${formulas.join(", ")}. Install it from brew.sh and try again.`,
    );
  }
  await runOk(brew, ["install", ...formulas], {
    log,
    timeoutMs: INSTALL_TIMEOUT_MS,
    env: { ...process.env, HOMEBREW_NO_AUTO_UPDATE: "1" },
  });
  composeCommand = null;
}

export async function colimaRunning(): Promise<boolean> {
  const colima = colimaPath();
  if (!colima) return false;
  return (await run(colima, ["status", COLIMA_PROFILE])).code === 0;
}

export interface ColimaSize {
  cpus: number;
  memoryGb: number;
}

export const colimaStartArgs = ({ cpus, memoryGb }: ColimaSize, home = homedir()): string[] => [
  "start",
  COLIMA_PROFILE,
  "--activate=false",
  "--vm-type",
  "vz",
  "--mount-type",
  "virtiofs",
  "--mount-inotify",
  "--mount",
  `${home}:w`,
  "--cpus",
  String(cpus),
  "--memory",
  String(memoryGb),
  "--disk",
  String(COLIMA_DISK_GB),
];

export async function startColima(size: ColimaSize, log: EnvLog): Promise<void> {
  const colima = colimaPath();
  if (!colima) throw new Error("Colima isn’t installed.");
  await runOk(colima, colimaStartArgs(size), { log, timeoutMs: COLIMA_START_TIMEOUT_MS });
}

export async function stopColima(log: EnvLog): Promise<void> {
  const colima = colimaPath();
  if (colima)
    await run(colima, ["stop", COLIMA_PROFILE], { log, timeoutMs: COLIMA_STOP_TIMEOUT_MS });
}

export async function deleteColima(log: EnvLog): Promise<void> {
  const colima = colimaPath();
  if (colima) {
    await run(colima, ["delete", COLIMA_PROFILE, "--force"], {
      log,
      timeoutMs: COLIMA_STOP_TIMEOUT_MS,
    });
  }
}

export const insideMountedHome = (path: string, home = homedir()) =>
  path === home || path.startsWith(`${home}/`);
