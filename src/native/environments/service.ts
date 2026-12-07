import { promises as dnsPromises } from "dns";
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { cpus, totalmem } from "os";
import { join } from "path";
import * as settings from "@native/db/repositories/settings.repo";
import { runJob } from "@native/jobs/jobs";
import { windowTier } from "@native/jobs/tiers";
import { readPreferences } from "@native/main/preferences";
import { getNexDir } from "@native/paths";
import { removeAppleLeftovers } from "./apple-leftovers";
import { run, runOk, type EnvLog } from "./cli";
import { DOCKER_PS_FORMAT, parseDockerPs, parseStats } from "./compose-plan";
import {
  colimaPath,
  colimaRunning,
  composeRun,
  deleteColima,
  detectTools,
  dockerPath,
  dockerRun,
  installTools,
  missingFormulas,
  startColima,
  stopColima,
  type ColimaSize,
  type DockerTools,
} from "./docker";
import {
  engineEpoch,
  engineUsage,
  forgetEngine,
  freshEngine,
  recordEngine,
  type EngineSnapshot,
} from "./engine-snapshot";
import { envInstance } from "./instance";
import { NEX_DOMAIN, NEX_LABEL, PROJECT_LABEL, projectKey } from "./labels";
import { refreshNexAddresses, registerAddressCommands, unregisterAddressCommands } from "./nex-dns";
import { adminAppleScript, friendlyError, memoryChoices } from "./parse";
import { blockedPorts } from "./proxy";
import {
  completeSetup,
  failStep,
  finishStep,
  newSetup,
  resumeIndex,
  secondsLabel,
  SETUP_STEPS,
  startStep,
  stepDetail,
} from "./setup-steps";
import { budgetGb } from "./task-env-plan";
import type { EnvironmentStatus, EnvSetupState, EnvStepId, EnvUnsupportedReason } from "./types";

const STATE_KEY = "environments";
const PASSWORD_DETAIL = "Confirm with your password in the macOS dialog.";
const ADMIN_TIMEOUT_MS = 10 * 60_000;
const CHECK_TIMEOUT_MS = 5 * 60_000;
const CHECK_IMAGE = "docker.io/library/alpine:3.20";
const MIN_MACOS = 13;
const MAC_LOOPBACK = "127.0.0.1";
const LEGACY_DIRS = ["image", "scripts", "downloads", "resolver"];

const ENGINE = "colima";

interface StoredState {
  enabled: boolean;
  installedRuntime: boolean;
  cleanedApple?: boolean;
  engine?: typeof ENGINE;
}

const envDir = () => join(getNexDir(), "environments");
export const environmentLogPath = () => join(envDir(), "setup.log");

const readState = (): StoredState =>
  settings.get<StoredState>(STATE_KEY, { enabled: false, installedRuntime: false });

export const environmentsEnabled = () => {
  const state = readState();
  return state.enabled && state.engine === ENGINE;
};

const writeState = (patch: Partial<StoredState>) =>
  settings.set(STATE_KEY, { ...readState(), ...patch });

const hostMemoryGb = () => Math.round(totalmem() / 1024 ** 3);

export const log: EnvLog = (line) => {
  try {
    appendFileSync(environmentLogPath(), `${line}\n`);
  } catch {
    mkdirSync(envDir(), { recursive: true });
    appendFileSync(environmentLogPath(), `${line}\n`);
  }
};

let queue: Promise<unknown> = Promise.resolve();
export function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

export async function runAsAdmin(commands: readonly (readonly string[])[], output: EnvLog) {
  if (commands.length === 0) return;
  await runOk("osascript", ["-e", adminAppleScript(commands)], {
    log: output,
    timeoutMs: ADMIN_TIMEOUT_MS,
  });
}

export function colimaSize(hostCpus = cpus().length): ColimaSize {
  return {
    cpus: Math.min(Math.max(hostCpus - 2, 2), 8),
    memoryGb: budgetGb(readPreferences().envMemory, memoryChoices(hostMemoryGb())),
  };
}

export const engineRunning = () => colimaRunning();

let startingEngine: Promise<void> | null = null;

export async function ensureEngine(): Promise<void> {
  if (await colimaRunning()) return;
  startingEngine ??= (async () => {
    log("Starting Colima");
    await startColima(colimaSize(), log);
  })().finally(() => {
    startingEngine = null;
    forgetChecks();
  });
  await startingEngine;
  if (!(await colimaRunning())) throw new Error("Colima didn’t start.");
}

const listeners = new Set<(state: EnvSetupState) => void>();
let setup: EnvSetupState | null = null;
let running: Promise<EnvSetupState> | null = null;

function publish(next: EnvSetupState) {
  setup = next;
  for (const listener of listeners) listener(next);
}

export function onSetupProgress(listener: (state: EnvSetupState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const latest = () => setup as EnvSetupState;

async function registerAddresses(onPrompt: () => void): Promise<void> {
  const commands = await registerAddressCommands(join(envDir(), "resolver"));
  onPrompt();
  await runAsAdmin(commands, log);
  if (!refreshNexAddresses()) throw new Error(".nex addresses didn’t register.");
}

async function resolvesFromMac(address: string, expected: string): Promise<boolean> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const found = await dnsPromises.lookup(address, { family: 4 }).catch(() => null);
    if (found?.address === expected) return true;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return false;
}

async function checkEngine(onDetail: (detail: string) => void) {
  onDetail("Starting a test container");
  const started = Date.now();
  const result = await dockerRun(
    [
      "run",
      "--rm",
      "--label",
      `${NEX_LABEL}=${envInstance().label}`,
      CHECK_IMAGE,
      "sh",
      "-c",
      "nslookup registry-1.docker.io >/dev/null && echo nex-ok",
    ],
    { log, timeoutMs: CHECK_TIMEOUT_MS },
  );
  if (result.code !== 0 || !result.stdout.includes("nex-ok")) {
    throw new Error(
      `A test container couldn’t reach the internet: ${friendlyError(result.stderr || result.stdout)}`,
    );
  }
  const startedMs = Date.now() - started;
  if (envInstance().ownsMacNetwork) {
    onDetail("Opening a .nex address");
    if (!(await resolvesFromMac(`check-${Date.now().toString(36)}.${NEX_DOMAIN}`, MAC_LOOPBACK))) {
      throw new Error(
        ".nex addresses don’t resolve on this Mac. A VPN or DNS filter can block them.",
      );
    }
  }
  return startedMs;
}

type StepRunner = (index: number) => Promise<{ label: string; detail?: string }>;

const STEP_RUNNERS: Record<EnvStepId, StepRunner> = {
  runtime: async (index) => {
    const tools = await detectTools();
    const missing = missingFormulas(tools);
    if (missing.length === 0) {
      return {
        label: `Colima ${tools.colimaVersion ?? ""} ready`.trim(),
        detail: "Already on this Mac",
      };
    }
    publish(stepDetail(latest(), index, `Installing ${missing.join(", ")} with Homebrew`));
    await installTools(missing, log);
    writeState({ installedRuntime: true });
    const installed = await detectTools();
    if (missingFormulas(installed).length > 0) throw new Error("Colima and Docker didn’t install.");
    return { label: `Colima ${installed.colimaVersion ?? ""} installed`.trim() };
  },
  system: async (index) => {
    const size = colimaSize();
    if (!(await colimaRunning())) {
      publish(
        stepDetail(
          latest(),
          index,
          `Starting a Linux machine · ${size.cpus} CPUs · ${size.memoryGb} GB`,
        ),
      );
      await startColima(size, log);
    }
    if (!(await colimaRunning())) throw new Error("Colima didn’t start.");
    if (!readState().cleanedApple) {
      await removeAppleLeftovers(log).catch(() => {});
      writeState({ cleanedApple: true });
    }
    for (const dir of LEGACY_DIRS) rmSync(join(envDir(), dir), { recursive: true, force: true });
    return { label: "Colima running", detail: `${size.cpus} CPUs · ${size.memoryGb} GB` };
  },
  addresses: async (index) => {
    if (!envInstance().ownsMacNetwork) {
      return { label: ".localhost addresses", detail: "The installed Nex owns .nex" };
    }
    if (refreshNexAddresses()) {
      return { label: ".nex addresses registered", detail: "Already on this Mac" };
    }
    await registerAddresses(() => publish(stepDetail(latest(), index, PASSWORD_DETAIL)));
    return { label: ".nex addresses registered" };
  },
  check: async (index) => {
    const startedMs = await checkEngine((detail) => publish(stepDetail(latest(), index, detail)));
    return {
      label: "A test container ran and answered",
      detail: `started in ${secondsLabel(startedMs)}`,
    };
  },
};

const RUNNING_DETAIL: Partial<Record<EnvStepId, string>> = {
  runtime: "Installs Colima and Docker with Homebrew the first time.",
  system: "Starts the Linux machine your environments run in.",
  check: "Starts a test container and opens a .nex address.",
};

async function runSetup(from: number): Promise<EnvSetupState> {
  for (let index = from; index < SETUP_STEPS.length; index++) {
    const id = SETUP_STEPS[index];
    publish(startStep(latest(), index, RUNNING_DETAIL[id]));
    try {
      const { label, detail } = await STEP_RUNNERS[id](index);
      publish(finishStep(latest(), index, label, detail));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log(`Failed: ${message}`);
      publish(failStep(latest(), index, friendlyError(message), Date.now()));
      return latest();
    }
  }
  writeState({ enabled: true, engine: ENGINE });
  publish(completeSetup(latest(), Date.now()));
  return latest();
}

export function setupEnvironments(): EnvSetupState {
  if (running && setup) return setup;
  const from = resumeIndex(setup);
  if (from > 0 && setup) {
    publish(startStep(setup, from));
  } else {
    mkdirSync(envDir(), { recursive: true });
    writeFileSync(environmentLogPath(), `Nex environments setup · ${new Date().toISOString()}\n`);
    publish(newSetup(Date.now()));
  }
  forgetChecks();
  running = exclusive(() => runSetup(from)).finally(() => {
    running = null;
    forgetChecks();
  });
  return latest();
}

interface HostSupport {
  macos: string;
  reason: EnvUnsupportedReason | null;
}

let knownHost: HostSupport | null = null;
let knownTools: { binaries: string; tools: DockerTools } | null = null;

function forgetChecks() {
  knownTools = null;
  forgetEngine();
}

async function hostSupport(): Promise<HostSupport> {
  if (knownHost) return knownHost;
  const macos = (await run("sw_vers", ["-productVersion"])).stdout.trim();
  const major = Number(macos.split(".")[0]) || 0;
  const host = { macos, reason: major >= MIN_MACOS ? null : ("macos" as const) };
  if (macos) knownHost = host;
  return host;
}

async function installedTools(): Promise<DockerTools> {
  const binaries = `${colimaPath()}|${dockerPath()}`;
  if (knownTools?.binaries === binaries) return knownTools.tools;
  const tools = await detectTools();
  knownTools = missingFormulas(tools).length === 0 ? { binaries, tools } : null;
  return tools;
}

async function probeEngine(): Promise<EngineSnapshot> {
  const since = engineEpoch();
  if (!(await colimaRunning())) {
    recordEngine(since, false);
    return { at: Date.now(), running: false, containers: [], memory: new Map() };
  }
  const [listed, stats] = await Promise.all([
    dockerRun([
      "ps",
      "--all",
      "--filter",
      `label=${NEX_LABEL}=${envInstance().label}`,
      "--format",
      DOCKER_PS_FORMAT,
    ]),
    dockerRun(["stats", "--no-stream", "--format", "{{.Name}}\t{{.MemUsage}}"]),
  ]);
  const containers = listed.code === 0 ? parseDockerPs(listed.stdout) : [];
  const memory = stats.code === 0 ? parseStats(stats.stdout) : new Map<string, number>();
  recordEngine(since, true, containers, memory);
  return { at: Date.now(), running: true, containers, memory };
}

const NO_USAGE = { containers: 0, running: 0, usedGb: 0 };

export async function getEnvironmentStatus(): Promise<EnvironmentStatus> {
  const host = await hostSupport();
  const stored = readState();
  const tools = await installedTools();
  const installed = missingFormulas(tools).length === 0;
  const engine = installed
    ? (freshEngine() ??
      (await runJob({
        key: "environments:probe",
        kind: "awaited",
        tier: windowTier,
        run: probeEngine,
      })))
    : null;
  const up = engine?.running ?? false;
  return {
    supported: host.reason === null,
    reasonUnsupported: host.reason,
    macos: host.macos,
    hostMemoryGb: hostMemoryGb(),
    memoryChoices: memoryChoices(hostMemoryGb()),
    enabled: environmentsEnabled(),
    runtime: {
      installed,
      version: tools.colimaVersion,
      path: colimaPath(),
      compatible: installed,
      installedByNex: stored.installedRuntime,
      running: up,
    },
    dns: {
      domain: NEX_DOMAIN,
      registered: !envInstance().ownsMacNetwork || refreshNexAddresses(),
    },
    blockedPorts: blockedPorts(),
    usage: engine?.running ? engineUsage(engine, `${envInstance().prefix}-`) : NO_USAGE,
    setup,
  };
}

async function projectsLabelled(label: string): Promise<string[]> {
  const result = await dockerRun([
    "ps",
    "--all",
    "--filter",
    `label=${label}`,
    "--format",
    DOCKER_PS_FORMAT,
  ]);
  if (result.code !== 0) return [];
  return [
    ...new Set(
      parseDockerPs(result.stdout)
        .map((item) => item.project)
        .filter(Boolean),
    ),
  ];
}

const downAll = async (projects: readonly string[]) => {
  for (const project of projects) {
    await composeRun(["-p", project, "down", "--volumes", "--remove-orphans", "--rmi", "local"], {
      log,
      timeoutMs: CHECK_TIMEOUT_MS,
    });
  }
};

export async function removeProjectEnvironments(projectPath: string): Promise<void> {
  if (!(await colimaRunning())) return;
  log(`Removing the environments of ${projectPath}`);
  await downAll(await projectsLabelled(`${PROJECT_LABEL}=${projectKey(projectPath)}`)).catch(
    (error: unknown) =>
      log(`Couldn’t remove them: ${error instanceof Error ? error.message : String(error)}`),
  );
}

export function restartEnvironments(): Promise<void> {
  forgetChecks();
  return exclusive(async () => {
    log("Restarting Colima");
    if (await colimaRunning()) await stopColima(log);
    await startColima(colimaSize(), log);
  }).finally(forgetChecks);
}

export function repairAddresses(): Promise<void> {
  forgetChecks();
  return exclusive(async () => {
    log("Repairing .nex addresses");
    if (envInstance().ownsMacNetwork && !refreshNexAddresses()) {
      await registerAddresses(() => {});
    }
  }).finally(forgetChecks);
}

export function uninstallEnvironments(): Promise<void> {
  forgetChecks();
  return exclusive(async () => {
    log("Removing environments");
    if (await colimaRunning()) {
      await downAll(await projectsLabelled(`${NEX_LABEL}=${envInstance().label}`)).catch(() => {});
    }
    if (envInstance().ownsMacNetwork) await deleteColima(log);
    await runAsAdmin(unregisterAddressCommands(), log);
    refreshNexAddresses();
    writeState({ enabled: false, installedRuntime: false });
    setup = null;
    for (const dir of [...LEGACY_DIRS, "compose"]) {
      rmSync(join(envDir(), dir), { recursive: true, force: true });
    }
  }).finally(forgetChecks);
}
