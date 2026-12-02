import { appendFileSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import type { ProjectEnvironment } from "@native/db/types";
import { getNexDir } from "@native/paths";
import type { EnvLog } from "./cli";
import { generatedCompose } from "./compose-generate";
import {
  bindTargets,
  skippedServices,
  composeContainer,
  composeEntry,
  composeFiles,
  composeOverride,
  composeProject,
  DOCKER_PS_FORMAT,
  parseComposePs,
  parseDockerPs,
  parsePort,
  parseStats,
  type ComposeConfig,
  type ComposeEntry,
  type ComposeState,
  type DockerContainer,
  webPorts,
} from "./compose-plan";
import { composeOk, composeRun, dockerRun, insideMountedHome } from "./docker";
import { envInstance } from "./instance";
import { NEX_LABEL, projectKey } from "./labels";
import { friendlyError } from "./parse";
import type { ForwardBatch, MountTarget } from "./task-env-plan";

const UP_TIMEOUT_MS = 30 * 60_000;
const STOP_TIMEOUT_MS = 3 * 60_000;
const DOWN_TIMEOUT_MS = 5 * 60_000;
const EXEC_TIMEOUT_MS = 30 * 60_000;
export const STOP_SECONDS = 30;

const composeDir = () => join(getNexDir(), "environments", "compose");

export interface ComposeTarget {
  slug: string;
  env: ProjectEnvironment;
  projectPath: string;
  worktreePath: string;
}

export interface PreparedProject {
  args: string[];
  services: string[];
  config: ComposeConfig;
  entry: ComposeEntry | null;
  binds: MountTarget[];
  webPorts: Record<string, number>;
}

export async function prepareProject(target: ComposeTarget, log: EnvLog): Promise<PreparedProject> {
  const { slug, env, worktreePath, projectPath } = target;
  if (!insideMountedHome(worktreePath)) {
    throw new Error(`Environments only run projects inside your home folder, not ${worktreePath}.`);
  }
  const project = composeProject(slug);
  mkdirSync(composeDir(), { recursive: true });
  const files = composeFiles(env);
  const base = files.length > 0 ? files.map((file) => join(worktreePath, file)) : [];
  if (base.length === 0) {
    const generated = join(composeDir(), `${project}.yaml`);
    writeFileSync(generated, generatedCompose(env));
    base.push(generated);
  }
  const fileArgs = base.flatMap((file) => ["-f", file]);
  const scope = ["-p", project, "--project-directory", worktreePath];
  const config = JSON.parse(
    await composeOk(
      [
        ...scope,
        ...fileArgs,
        "--profile",
        "*",
        "config",
        "--no-env-resolution",
        "--format",
        "json",
      ],
      { log },
    ),
  ) as ComposeConfig;
  const override = join(composeDir(), `${project}.override.yaml`);
  writeFileSync(
    override,
    composeOverride(config, {
      slug,
      worktreePath,
      projectKey: projectKey(projectPath),
      services: env.services,
      edited: env.source === "edited",
    }),
  );
  const skipped = new Set(skippedServices(config, env.services, env.source === "edited"));
  if (skipped.size > 0)
    log(`Not running ${[...skipped].join(", ")}: removed from this environment`);
  return {
    args: [...scope, ...fileArgs, "-f", override, "--profile", "*"],
    services:
      skipped.size > 0 ? Object.keys(config.services).filter((name) => !skipped.has(name)) : [],
    config,
    entry: composeEntry(config),
    binds: bindTargets(config, worktreePath, slug),
    webPorts: webPorts(config),
  };
}

export interface UpOptions {
  build: boolean;
  log: EnvLog;
  signal?: AbortSignal;
  onLine?: (line: string) => void;
  outputFile?: string;
  services?: readonly string[];
}

export const upLogPath = (slug: string) => join(composeDir(), `${composeProject(slug)}.up.log`);

export async function upProject(args: readonly string[], options: UpOptions) {
  const { outputFile } = options;
  if (outputFile) {
    mkdirSync(composeDir(), { recursive: true });
    writeFileSync(outputFile, "");
  }
  const onLine = (line: string) => {
    if (outputFile) appendFileSync(outputFile, `${line}\n`);
    options.onLine?.(line);
  };
  const result = await composeRun(
    [
      "--progress",
      "plain",
      ...args,
      "up",
      "--detach",
      "--remove-orphans",
      ...(options.build ? ["--build"] : ["--no-build"]),
      ...(options.services ?? []),
    ],
    { log: options.log, signal: options.signal, onLine, timeoutMs: UP_TIMEOUT_MS },
  );
  if (outputFile && result.code === 0) rmSync(outputFile, { force: true });
  return { ok: result.code === 0, output: `${result.stdout}\n${result.stderr}` };
}

export async function projectStates(slug: string): Promise<ComposeState[]> {
  const result = await composeRun(["-p", composeProject(slug), "ps", "--all", "--format", "json"]);
  return result.code === 0 ? parseComposePs(result.stdout) : [];
}

export const stopProject = (slug: string, log: EnvLog) =>
  composeRun(["-p", composeProject(slug), "stop", "--timeout", String(STOP_SECONDS)], {
    log,
    timeoutMs: STOP_TIMEOUT_MS,
  });

export async function restartService(slug: string, service: string, log: EnvLog): Promise<void> {
  await composeOk(
    ["-p", composeProject(slug), "restart", "--timeout", String(STOP_SECONDS), service],
    { log, timeoutMs: STOP_TIMEOUT_MS },
  );
}

export function downProject(slug: string, log: EnvLog) {
  rmSync(upLogPath(slug), { force: true });
  return composeRun(
    ["-p", composeProject(slug), "down", "--volumes", "--remove-orphans", "--rmi", "local"],
    { log, timeoutMs: DOWN_TIMEOUT_MS },
  );
}

export async function projectVolumes(slug: string): Promise<string[]> {
  const result = await dockerRun([
    "volume",
    "ls",
    "--quiet",
    "--filter",
    `label=com.docker.compose.project=${composeProject(slug)}`,
  ]);
  return result.code === 0 ? result.stdout.split("\n").filter(Boolean) : [];
}

export async function removeVolumes(names: readonly string[], log: EnvLog): Promise<void> {
  if (names.length > 0) await dockerRun(["volume", "rm", "--force", ...names], { log });
}

export async function publishedPort(
  container: string,
  port: number,
): Promise<{ host: string; port: number } | null> {
  const result = await dockerRun(["port", container, String(port)]);
  return result.code === 0 ? parsePort(result.stdout) : null;
}

export async function nexContainers(): Promise<DockerContainer[]> {
  const result = await dockerRun([
    "ps",
    "--all",
    "--filter",
    `label=${NEX_LABEL}=${envInstance().label}`,
    "--format",
    DOCKER_PS_FORMAT,
  ]);
  return result.code === 0 ? parseDockerPs(result.stdout) : [];
}

export async function containerMemory(): Promise<Map<string, number>> {
  const result = await dockerRun(["stats", "--no-stream", "--format", "{{.Name}}\t{{.MemUsage}}"]);
  return result.code === 0 ? parseStats(result.stdout) : new Map();
}

export async function lastLogLine(container: string): Promise<string | undefined> {
  const result = await dockerRun(["logs", "--tail", "1", container]);
  return `${result.stdout}\n${result.stderr}`.trim().split("\n").at(-1)?.trim() || undefined;
}

export async function serviceLogs(slug: string, service: string, lines: number): Promise<string> {
  const result = await dockerRun([
    "logs",
    "--tail",
    String(lines),
    composeContainer(slug, service),
  ]);
  return result.code === 0 ? `${result.stdout}${result.stderr}` : "";
}

async function entrypointOf(container: string): Promise<string[]> {
  const result = await dockerRun(["inspect", "--format", "{{json .Config.Entrypoint}}", container]);
  try {
    const parsed: unknown = JSON.parse(result.stdout.trim());
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function execStep(
  slug: string,
  service: string,
  command: string,
  log: EnvLog,
  signal?: AbortSignal,
): Promise<void> {
  const container = composeContainer(slug, service);
  const entrypoint = await entrypointOf(container);
  const result = await dockerRun(["exec", container, ...entrypoint, "sh", "-c", command], {
    log,
    signal,
    timeoutMs: EXEC_TIMEOUT_MS,
  });
  if (result.code !== 0 && !signal?.aborted) {
    const last = `${result.stdout}\n${result.stderr}`.trim().split("\n").at(-1);
    throw new Error(`${command} failed${last ? `: ${friendlyError(last)}` : ""}`);
  }
}

const TOUCH_TIMEOUT_MS = 10_000;

export const touchInContainer = (batch: ForwardBatch) =>
  dockerRun(
    [
      "exec",
      batch.container,
      "sh",
      "-c",
      'for f; do touch -c -r "$f" "$f"; done',
      "sh",
      ...batch.paths,
    ],
    { timeoutMs: TOUCH_TIMEOUT_MS },
  );
