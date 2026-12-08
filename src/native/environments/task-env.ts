import { existsSync, statSync, watch } from "fs";
import { readFile } from "fs/promises";
import { totalmem } from "os";
import { join } from "path";
import { createTerminalForSession } from "@native/agents/agent-terminal";
import { onAgentActivity, refreshAgentSystemNote } from "@native/agents/agent-runner";
import { registerSpawnSource } from "@native/agents/spawn-plan";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as settings from "@native/db/repositories/settings.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { Project, ProjectEnvironment, Session, Terminal } from "@native/db/types";
import { isIgnored } from "@native/git/watcher";
import { isWindowLive } from "@native/agents/attention";
import { runJob } from "@native/jobs/jobs";
import { outsideJobs } from "@native/jobs/qos";
import { windowTier } from "@native/jobs/tiers";
import { readPreferences } from "@native/main/preferences";
import { awaitServices } from "./compose-ready";
import { engineEpoch, recordEngine } from "./engine-snapshot";
import {
  containerMemory,
  downProject,
  execStep,
  lastLogLine,
  nexContainers,
  prepareProject,
  projectStates,
  projectVolumes,
  publishedPort,
  restartService,
  serviceLogs,
  stopProject,
  touchInContainer,
  upProject,
  upLogPath,
} from "./compose-engine";
import {
  buildingService,
  builtServices,
  composeContainer,
  composeProject,
  failedBuild,
  failureReason,
  type ComposeEntry,
  type DockerContainer,
} from "./compose-plan";
import { migratesOnStart } from "./detect-prepare";
import { agentComposeCommand, agentDockerEnv, composeRun, composeShellCommand } from "./docker";
import {
  buildLog,
  envProblemMessage,
  envProblems,
  isBuildFailure,
  lastLines,
  type EnvProblem,
} from "./env-problem";
import { dataServices, stepServices } from "./env-steps";
import { envInstance } from "./instance";
import { friendlyError, gbFromBytes, memoryChoices } from "./parse";
import {
  blockedPorts,
  checkProxyPorts,
  configureProxy,
  forgetAddresses,
  onProxyChange,
  proxyEntryPort,
  setProxyTasks,
} from "./proxy";
import { nexAddressesOn, onNexAddressesChange, refreshNexAddresses, startNexDns } from "./nex-dns";
import { projectFiles } from "./project-files";
import { proxyTask } from "./proxy-routing";
import {
  engineRunning,
  ensureEngine,
  environmentLogPath,
  environmentsEnabled,
  exclusive,
  log,
} from "./service";
import {
  agentEnvironmentNote,
  admit,
  budgetGb,
  downFrom,
  environmentMemoryMb,
  forwardedPath,
  forwardPlan,
  idleToPause,
  initialServices,
  notesEnvironment,
  observedStatus,
  pauseAfterMs,
  pauseSuggestion,
  reconciledStatus,
  runAtMost,
  serviceUrl,
  slugSource,
  startsByItself,
  startsOnView,
  TASK_ENVS_KEY,
  taskSlug,
  type AddressOptions,
  type IdleCandidate,
  type MountTarget,
} from "./task-env-plan";
import type {
  EnvLogSection,
  StoredTaskEnv,
  TaskEnvPause,
  TaskEnvService,
  TaskEnvState,
  TaskEnvStatus,
  TaskEnvStepState,
} from "./types";

const POLL_MS = 15_000;
const FORWARD_DEBOUNCE_MS = 150;
const USAGE_FRESH_MS = 5_000;
const IDLE_HINT_MS = 5 * 60_000;
const START_ESTIMATE_MB = 2048;

// Compose limits aren't enforced in Colima, so admission counts real use plus a fixed guess per start.
const startEstimate = (live: Live) => Math.min(live.state.memoryMb, START_ESTIMATE_MB);

const ACTIVE: ReadonlySet<TaskEnvStatus> = new Set(["starting", "running", "down"]);

interface Live {
  state: TaskEnvState;
  env: ProjectEnvironment;
  controller: AbortController | null;
  starting: Promise<void> | null;
  stopping: Promise<void> | null;
  fresh: boolean;
  seeded: boolean;
  restarting: Set<string>;
  exited: Set<string>;
  entry: ComposeEntry | null;
  binds: MountTarget[];
  stopForwarding: (() => void) | null;
}

const envs = new Map<string, Live>();
const queue: string[] = [];
const listeners = new Set<(state: TaskEnvState) => void>();
const agentRunning = new Set<string>();
const skipNextView = new Set<string>();
let viewing: string | null = null;
let usage = { at: 0, usedGb: 0 };
let advancing: Promise<void> = Promise.resolve();
let started = false;

const readStored = () => settings.get<Record<string, StoredTaskEnv>>(TASK_ENVS_KEY, {});

function store(sessionId: string, record: StoredTaskEnv | null) {
  const { [sessionId]: _previous, ...rest } = readStored();
  settings.set(TASK_ENVS_KEY, record ? { ...rest, [sessionId]: record } : rest);
}

const seededFlag = (live: Live) => (live.seeded ? {} : { seeded: false });
const entryField = (live: Live) => (live.entry ? { entry: live.entry } : {});

function persist(live: Live) {
  const { state } = live;
  if (state.status === "running" || state.status === "down") {
    store(state.sessionId, {
      slug: state.slug,
      status: "running",
      readyMs: state.readyMs,
      ...seededFlag(live),
      ...entryField(live),
    });
  } else if (state.status === "paused") {
    store(state.sessionId, {
      slug: state.slug,
      status: "paused",
      pausedAt: state.pausedAt,
      pausedReason: state.pausedReason,
      idleMinutes: state.idleMinutes,
      ...seededFlag(live),
      ...entryField(live),
    });
  } else if (state.status === "failed") {
    store(state.sessionId, {
      slug: state.slug,
      status: "failed",
      error: state.error,
      ...seededFlag(live),
      ...entryField(live),
    });
  }
}

export function onTaskEnvironment(listener: (state: TaskEnvState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish(state: TaskEnvState) {
  for (const listener of listeners) listener(state);
  routeAddresses();
}

const ROUTED: ReadonlySet<TaskEnvStatus> = new Set(["starting", "running", "down", "paused"]);

function routeAddresses() {
  const tasks = [...envs.values()]
    .filter((live) => ROUTED.has(live.state.status))
    .map(({ env, state, entry }) =>
      proxyTask(env, state.slug, state.startedAt ?? 0, state.status === "paused", entry),
    );
  const viewed = viewing ? (envs.get(viewing)?.state.slug ?? null) : null;
  void setProxyTasks(tasks, viewed);
}

const addressOptions = (entry: ComposeEntry | null = null): AddressOptions => ({
  port: proxyEntryPort(),
  nex: nexAddressesOn(),
  entry,
});

function followProxy() {
  const blocked = blockedPorts();
  for (const live of envs.values()) {
    const { env, state } = live;
    const addresses = addressOptions(live.entry);
    const owners = new Map(
      proxyTask(env, state.slug, 0, false, live.entry).services.flatMap((service) =>
        service.ports.map((port) => [port.host, service.name] as const),
      ),
    );
    const mine = blocked.flatMap((item) => {
      const service = owners.get(item.port);
      return service ? [{ ...item, service }] : [];
    });
    const defs = new Map(env.services.map((service) => [service.name, service]));
    const fresh = new Map(
      initialServices(env, state.slug, "stopped", addresses).map((item) => [item.name, item]),
    );
    const services = state.services.map((service) => {
      const def = defs.get(service.name);
      if (def) return { ...service, ...serviceUrl(env, def, state.slug, addresses) };
      const entry = fresh.get(service.name);
      return entry
        ? { ...service, address: entry.address, url: entry.url, localhostUrl: entry.localhostUrl }
        : service;
    });
    const next = { blockedPorts: mine.length > 0 ? mine : undefined, services };
    const current = { blockedPorts: state.blockedPorts, services: state.services };
    if (JSON.stringify(next) !== JSON.stringify(current)) update(live, next);
  }
}

function update(live: Live, patch: Partial<TaskEnvState>) {
  live.state = { ...live.state, ...patch };
  publish(live.state);
}

function updateServices(live: Live, names: readonly string[], patch: Partial<TaskEnvService>) {
  update(live, {
    services: live.state.services.map((service) =>
      names.includes(service.name) ? { ...service, ...patch } : service,
    ),
  });
}

interface TaskContext {
  session: Session;
  project: Project;
  env: ProjectEnvironment;
}

function context(sessionId: string): TaskContext | null {
  const session = sessionRepo.getById(sessionId);
  const project = session ? projectRepo.getById(session.projectId) : null;
  const env = project?.environment;
  if (!session || session.kind === "chat" || !project || !env || env.services.length === 0) {
    return null;
  }
  return { session, project, env };
}

const deletingSlugs = new Set<string>();

export function takenEnvSlugs(exceptSessionId?: string): Set<string> {
  return new Set([
    ...sessionRepo
      .getAll()
      .filter((item) => item.id !== exceptSessionId)
      .map((item) => item.envSlug)
      .filter(Boolean),
    ...deletingSlugs,
  ]);
}

function ensureSlug(session: Session): string {
  if (session.envSlug) return session.envSlug;
  const slug = taskSlug(slugSource(session.name, session.title), takenEnvSlugs(session.id));
  sessionRepo.setEnvSlug(session.id, slug);
  return slug;
}

function liveFor(sessionId: string): Live | null {
  const existing = envs.get(sessionId);
  if (existing) return existing;
  const ctx = context(sessionId);
  if (!ctx) return null;
  const slug = ensureSlug(ctx.session);
  const record = readStored()[sessionId];
  const entry = record?.entry ?? null;
  const live: Live = {
    env: ctx.env,
    state: {
      sessionId,
      projectId: ctx.project.id,
      slug,
      status: "none",
      services: initialServices(ctx.env, slug, "stopped", addressOptions(entry)),
      steps: [],
      memoryMb: environmentMemoryMb(ctx.env),
      usedGb: 0,
      lastActiveAt: Date.now(),
      idle: false,
    },
    controller: null,
    starting: null,
    stopping: null,
    fresh: false,
    seeded: record?.seeded !== false,
    restarting: new Set(),
    exited: new Set(),
    entry,
    binds: [],
    stopForwarding: null,
  };
  envs.set(sessionId, live);
  return live;
}

export const taskEnvironments = (): TaskEnvState[] => [...envs.values()].map((live) => live.state);

const hostMemoryGb = () => Math.round(totalmem() / 1024 ** 3);

function budget() {
  const prefs = readPreferences();
  return {
    maxRunning: runAtMost(prefs.envRunAtMost),
    memoryGb: budgetGb(prefs.envMemory, memoryChoices(hostMemoryGb())),
  };
}

const ownContainers = (containers: readonly DockerContainer[], slug: string) =>
  containers.filter((item) => item.project === composeProject(slug));

async function measure(): Promise<Map<string, number>> {
  const memory = await containerMemory();
  const prefix = `${envInstance().prefix}-`;
  const total = [...memory]
    .filter(([name]) => name.startsWith(prefix) && !name.startsWith(`${prefix}check-`))
    .reduce((sum, [, bytes]) => sum + bytes, 0);
  usage = { at: Date.now(), usedGb: gbFromBytes(total) };
  return memory;
}

function candidates(): IdleCandidate[] {
  return [...envs.values()].map(({ state }) => ({
    sessionId: state.sessionId,
    status: state.status,
    lastActiveAt: state.lastActiveAt,
    viewing: viewing === state.sessionId,
    agentRunning: agentRunning.has(state.sessionId),
  }));
}

function taskTitle(sessionId: string) {
  const session = sessionRepo.getById(sessionId);
  return session ? session.title || session.name : "another task";
}

async function admitQueued(): Promise<void> {
  while (queue.length > 0) {
    const sessionId = queue[0] as string;
    const live = envs.get(sessionId);
    if (!live || live.state.status !== "queued") {
      queue.shift();
      continue;
    }
    if (Date.now() - usage.at > USAGE_FRESH_MS) await measure().catch(() => null);
    const others = [...envs.values()].filter(
      (item) => item !== live && ACTIVE.has(item.state.status),
    );
    const load = {
      active: others.length,
      startingMb: others
        .filter((item) => item.state.status === "starting")
        .reduce((sum, item) => sum + startEstimate(item), 0),
      usedGb: usage.usedGb,
    };
    const limits = budget();
    const decision = admit(load, limits, startEstimate(live));
    if (!decision.ok) {
      const suggested = pauseSuggestion(candidates(), sessionId);
      update(live, {
        waiting: {
          reason: decision.reason,
          running: load.active,
          max: limits.maxRunning,
          usedGb: usage.usedGb,
          budgetGb: limits.memoryGb,
          ...(suggested
            ? { suggestion: { sessionId: suggested, title: taskTitle(suggested) } }
            : {}),
        },
      });
      return;
    }
    queue.shift();
    const starting = begin(live);
    live.starting = starting;
    void starting.finally(() => {
      if (live.starting === starting) live.starting = null;
    });
  }
}

function advance(): Promise<void> {
  advancing = advancing.then(admitQueued, admitQueued).catch(() => {});
  return advancing;
}

const turnedOff = (sessionId: string) => sessionRepo.getById(sessionId)?.envOff === true;

export function startTaskEnvironment(sessionId: string): TaskEnvState | null {
  if (!environmentsEnabled()) return null;
  const live = liveFor(sessionId);
  if (!live) return null;
  if (turnedOff(sessionId)) {
    sessionRepo.setEnvOff(sessionId, false);
    refreshAgentSystemNote(sessionId);
  }
  if (live.state.status === "queued" || ACTIVE.has(live.state.status)) return live.state;
  if (!queue.includes(sessionId)) queue.push(sessionId);
  update(live, { status: "queued", error: undefined, down: undefined, waiting: undefined });
  void advance();
  return live.state;
}

async function strictServices(env: ProjectEnvironment, worktreePath: string) {
  const files = projectFiles(worktreePath);
  const migrating = await Promise.all(
    env.services.map(async (service) =>
      (await migratesOnStart(files, service)) ? service.name : null,
    ),
  );
  return new Set([
    ...dataServices(env).map((service) => service.name),
    ...stepServices(env),
    ...migrating.filter((name): name is string => name !== null),
  ]);
}

function updateStep(live: Live, index: number, state: TaskEnvStepState) {
  update(live, {
    steps: live.state.steps.map((step, at) => (at === index ? { ...step, state } : step)),
  });
}

async function runTaskPrepare(
  live: Live,
  env: ProjectEnvironment,
  name: string,
  signal: AbortSignal,
) {
  for (const step of (env.taskPrepare ?? []).filter((item) => item.service === name)) {
    if (signal.aborted) return;
    updateServices(live, [name], { detail: step.command });
    await execStep(live.state.slug, name, step.command, log, signal);
  }
}

async function runPrepare(live: Live, env: ProjectEnvironment, signal: AbortSignal) {
  for (const [index, step] of (env.prepare ?? []).entries()) {
    if (signal.aborted) return;
    updateStep(live, index, "running");
    try {
      await execStep(live.state.slug, step.service, step.command, log, signal);
    } catch (error) {
      updateStep(live, index, "failed");
      throw error;
    }
    if (signal.aborted) return;
    updateStep(live, index, "done");
  }
  live.seeded = true;
}

const INTERRUPTED =
  "Nex quit while it was preparing the data. Start it again to begin from scratch.";

function brokenSummary(broken: readonly string[]): string {
  return broken.length === 1
    ? `${broken[0]} didn’t start`
    : `${broken.length} services didn’t start: ${broken.join(", ")}`;
}

function fail(live: Live, message: string) {
  log(`Environment of ${live.state.slug} failed: ${message}`);
  live.fresh = true;
  update(live, { status: "failed", error: message });
  persist(live);
  void stopProject(live.state.slug, log).catch(() => {});
}

async function begin(live: Live): Promise<void> {
  const ctx = context(live.state.sessionId);
  if (!ctx) {
    update(live, { status: "none" });
    return;
  }
  const { session, project, env } = ctx;
  const { slug } = live.state;
  const controller = new AbortController();
  live.controller = controller;
  const { signal } = controller;
  const startedAt = Date.now();
  live.exited.clear();
  live.env = env;
  forgetAddresses(slug);
  update(live, {
    status: "starting",
    startedAt,
    services: initialServices(env, slug, "waiting", addressOptions(live.entry)),
    memoryMb: environmentMemoryMb(env),
    steps: [],
    error: undefined,
    down: undefined,
    waiting: undefined,
    pausedAt: undefined,
    pausedReason: undefined,
    idleMinutes: undefined,
    readyMs: undefined,
    lastActiveAt: Date.now(),
  });
  try {
    await live.stopping;
    await ensureEngine();
    if (signal.aborted) return;
    const prepared = await prepareProject(
      { slug, env, projectPath: project.path, worktreePath: session.worktreePath },
      log,
    );
    live.entry = prepared.entry;
    live.binds = prepared.binds;
    update(live, { services: initialServices(env, slug, "waiting", addressOptions(live.entry)) });
    const existing = await projectVolumes(slug);
    const containers = await projectStates(slug);
    if (!live.seeded && existing.length > 0) {
      await composeRun(["-p", composeProject(slug), "down", "--volumes"], { log });
    }
    const seeding = (env.prepare ?? []).length > 0 && (!live.seeded || existing.length === 0);
    if (seeding) {
      live.seeded = false;
      store(live.state.sessionId, { slug, status: "failed", error: INTERRUPTED, seeded: false });
      update(live, { steps: (env.prepare ?? []).map((step) => ({ ...step, state: "pending" })) });
    }
    const names = env.services.map((service) => service.name);
    const builds = builtServices(prepared.config);
    const build = live.fresh || containers.length === 0 || seeding;
    if (signal.aborted) return;
    const up = await exclusive(() =>
      upProject(prepared.args, {
        build,
        log,
        signal,
        outputFile: upLogPath(slug),
        services: prepared.services,
        onLine: (line) => {
          const step = buildingService(line, builds);
          if (step && names.includes(step.service)) {
            updateServices(live, [step.service], { state: "building", detail: step.step });
          }
        },
      }),
    );
    if (signal.aborted) return;
    if (!up.ok) {
      const failed = failedBuild(up.output, builds);
      const reason = friendlyError(failureReason(up.output));
      if (failed) {
        log(`Failed: ${failed} didn’t build: ${reason}`);
        updateServices(live, [failed], { state: "failed", detail: `didn’t build: ${reason}` });
        updateServices(
          live,
          names.filter((name) => name !== failed),
          { state: "skipped", detail: `Waits for ${failed}` },
        );
        fail(live, `${failed} didn’t build: ${reason}`);
      } else {
        fail(live, reason || "Docker Compose couldn’t start the environment");
      }
      return;
    }
    forgetAddresses(slug);
    const broken = await awaitServices({
      slug,
      env,
      names,
      strict: await strictServices(env, session.worktreePath),
      webPorts: prepared.webPorts,
      signal,
      report: (targets, patch) => updateServices(live, targets, patch),
      onExited: (name) => live.exited.add(name),
      afterReady: (name) => runTaskPrepare(live, env, name, signal),
    });
    if (signal.aborted) return;
    if (broken.length > 0) {
      const detail = live.state.services.find((service) => service.name === broken[0])?.detail;
      fail(live, broken.length === 1 && detail ? `${broken[0]} ${detail}` : brokenSummary(broken));
      return;
    }
    if (!live.seeded) await runPrepare(live, env, signal);
    if (signal.aborted) return;
    forgetAddresses(slug);
    const readyMs = Date.now() - startedAt;
    log(`Environment of ${slug} ready in ${readyMs} ms`);
    live.fresh = false;
    updateServices(live, live.entry ? [live.entry.service] : [], { state: "ready" });
    update(live, { status: "running", readyMs, lastActiveAt: Date.now() });
    persist(live);
    startForwarding(live);
  } catch (error) {
    if (!signal.aborted) {
      fail(live, friendlyError(error instanceof Error ? error.message : String(error)));
    }
  } finally {
    if (live.controller === controller) live.controller = null;
    void advance();
  }
}

export function pauseTaskEnvironment(
  sessionId: string,
  reason: TaskEnvPause = "you",
  idleMinutes?: number,
): Promise<void> {
  const live = envs.get(sessionId);
  if (!live || !context(sessionId)) return Promise.resolve();
  const wasQueued = queue.indexOf(sessionId);
  if (wasQueued >= 0) queue.splice(wasQueued, 1);
  live.controller?.abort();
  live.stopForwarding?.();
  live.stopForwarding = null;
  update(live, {
    status: "paused",
    pausedAt: Date.now(),
    pausedReason: reason,
    idleMinutes,
    waiting: undefined,
    down: undefined,
    usedGb: 0,
    services: live.state.services.map((service) => ({
      ...service,
      state: "stopped",
      detail: undefined,
    })),
  });
  persist(live);
  forgetAddresses(live.state.slug);
  log(`Pausing the environment of ${live.state.slug}`);
  const { starting, stopping: previous } = live;
  const stopping = (async () => {
    await previous;
    await starting?.catch(() => {});
    await stopProject(live.state.slug, log).catch(() => {});
  })();
  live.stopping = stopping.finally(() => {
    if (live.stopping === stopping) live.stopping = null;
    void advance();
  });
  void advance();
  return live.stopping;
}

const FIX_LOG_LINES = 60;
const VIEW_LOG_LINES = 300;

async function problemLogs(
  state: TaskEnvState,
  problems: readonly EnvProblem[],
  limit: number,
): Promise<Map<string, string[]>> {
  const setupLog = await readFile(environmentLogPath(), "utf8").catch(() => "");
  const logs = new Map<string, string[]>();
  for (const { services, detail } of problems) {
    const name = services[0];
    if (!name) continue;
    const built = isBuildFailure(detail) ? buildLog(setupLog, name, limit) : null;
    if (built) {
      logs.set(name, built);
      continue;
    }
    const output = await serviceLogs(state.slug, name, limit);
    if (output.trim()) logs.set(name, lastLines(output, limit));
  }
  return logs;
}

export async function taskEnvironmentProblem(sessionId: string): Promise<string | null> {
  const state = envs.get(sessionId)?.state;
  if (!state) return null;
  const problems = envProblems(state);
  if (problems.length === 0) return null;
  return envProblemMessage(state, problems, await problemLogs(state, problems, FIX_LOG_LINES));
}

export async function taskEnvironmentFailureLog(sessionId: string): Promise<EnvLogSection[]> {
  const state = envs.get(sessionId)?.state;
  if (!state) return [];
  const problems = envProblems(state);
  const logs = await problemLogs(state, problems, VIEW_LOG_LINES);
  const sections = problems
    .filter((problem) => problem.services.length > 0)
    .map((problem) => ({ ...problem, lines: logs.get(problem.services[0] as string) ?? [] }));
  if (sections.some((section) => section.lines.length > 0)) return sections;
  const up = await readFile(upLogPath(state.slug), "utf8").catch(() => "");
  if (!up.trim()) return sections;
  const first = sections[0];
  return [
    {
      services: first?.services ?? [],
      detail: first?.detail ?? state.error ?? "",
      lines: lastLines(up, VIEW_LOG_LINES),
    },
  ];
}

export async function restartTaskEnvironment(sessionId: string, service?: string): Promise<void> {
  const live = envs.get(sessionId);
  const ctx = context(sessionId);
  if (!live || !ctx) return;
  const def = service ? ctx.env.services.find((item) => item.name === service) : undefined;
  if (!def || live.state.status === "paused" || live.state.status === "starting") {
    await pauseTaskEnvironment(sessionId, "restart");
    startTaskEnvironment(sessionId);
    return;
  }
  live.restarting.add(def.name);
  live.exited.delete(def.name);
  updateServices(live, [def.name], { state: "starting", detail: undefined });
  try {
    await restartService(live.state.slug, def.name, log);
    forgetAddresses(live.state.slug);
    const broken = await awaitServices({
      slug: live.state.slug,
      env: ctx.env,
      names: [def.name],
      strict: new Set(),
      signal: new AbortController().signal,
      report: (targets, patch) => updateServices(live, targets, patch),
      onExited: (name) => live.exited.add(name),
    });
    if (broken.length > 0) {
      const detail = live.state.services.find((item) => item.name === def.name)?.detail;
      throw new Error(detail ?? "didn’t start");
    }
    if (live.state.down?.service === def.name) {
      update(live, { status: "running", down: undefined });
      persist(live);
    }
  } catch (error) {
    const message = friendlyError(error instanceof Error ? error.message : String(error));
    updateServices(live, [def.name], { state: "failed", detail: message });
    update(live, { status: "down", down: downFrom(def.name, null, message) });
  } finally {
    live.restarting.delete(def.name);
  }
}

export async function deleteTaskEnvironment(sessionId: string): Promise<void> {
  const live = envs.get(sessionId);
  const slug =
    live?.state.slug || sessionRepo.getById(sessionId)?.envSlug || readStored()[sessionId]?.slug;
  const index = queue.indexOf(sessionId);
  if (index >= 0) queue.splice(index, 1);
  const pending = [live?.starting, live?.stopping];
  if (live) {
    live.controller?.abort();
    live.stopForwarding?.();
    envs.delete(sessionId);
    publish({ ...live.state, status: "none", services: [], usedGb: 0 });
  }
  store(sessionId, null);
  skipNextView.delete(sessionId);
  if (!slug) return;
  forgetAddresses(slug);
  log(`Deleting the environment of ${slug}`);
  deletingSlugs.add(slug);
  try {
    await Promise.all(pending.map((work) => work?.catch(() => {})));
    if (await engineRunning()) await downProject(slug, log).catch(() => {});
  } finally {
    deletingSlugs.delete(slug);
  }
  void advance();
}

export function pauseIdleTaskEnvironments(): Promise<void[]> {
  const idle = [...envs.values()].filter((live) => live.state.idle);
  return Promise.all(idle.map((live) => pauseTaskEnvironment(live.state.sessionId, "idle")));
}

function touch(sessionId: string) {
  const live = envs.get(sessionId);
  if (live) update(live, { lastActiveAt: Date.now(), idle: false });
}

export function forgetProjectEnvironments(projectId: string): void {
  for (const live of [...envs.values()]) {
    if (live.state.projectId !== projectId) continue;
    const { sessionId } = live.state;
    const index = queue.indexOf(sessionId);
    if (index >= 0) queue.splice(index, 1);
    live.controller?.abort();
    live.stopForwarding?.();
    envs.delete(sessionId);
    store(sessionId, null);
    publish({ ...live.state, status: "none", services: [], usedGb: 0 });
  }
  void advance();
}

export function viewTaskEnvironment(sessionId: string | null): void {
  if (viewing && viewing !== sessionId) touch(viewing);
  viewing = sessionId;
  routeAddresses();
  if (!sessionId || !environmentsEnabled()) return;
  touch(sessionId);
  if (skipNextView.delete(sessionId)) return;
  const live = liveFor(sessionId);
  if (live && startsOnView(live.state, turnedOff(sessionId))) startTaskEnvironment(sessionId);
}

export function startTaskEnvironmentOnCreate(sessionId: string): void {
  if (!environmentsEnabled() || !context(sessionId) || turnedOff(sessionId)) return;
  if (readPreferences().envStartOnCreate === false) {
    skipNextView.add(sessionId);
    return;
  }
  startTaskEnvironment(sessionId);
}

export function openTaskEnvironmentLogs(sessionId: string, service?: string): Terminal | null {
  const live = liveFor(sessionId);
  if (!live || !context(sessionId)) return null;
  const failedUp =
    !service && live.state.status === "failed" && existsSync(upLogPath(live.state.slug));
  const name = service ? `${service} logs` : failedUp ? "Start log" : "Logs";
  const existing = terminalRepo
    .getBySession(sessionId)
    .find((terminal) => terminal.type === "shell" && terminal.name === name);
  if (existing) return existing;
  return createTerminalForSession({
    sessionId,
    type: "shell",
    name,
    runCommand: composeShellCommand([
      "-p",
      composeProject(live.state.slug),
      "logs",
      "--follow",
      "--tail",
      service ? "200" : "50",
      ...(service ? [service] : []),
    ]),
  });
}

export function taskEnvironmentNote(sessionId: string): string | null {
  if (!environmentsEnabled()) return null;
  const live = liveFor(sessionId);
  if (!live || !notesEnvironment(live.state.status, turnedOff(sessionId))) return null;
  return agentEnvironmentNote(
    live.state.slug,
    live.state.services,
    agentComposeCommand(["-p", composeProject(live.state.slug)]),
  );
}

export async function taskEnvironmentSize(_sessionId: string): Promise<number | null> {
  return null;
}

function mtimeOf(path: string): number | null {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return null;
  }
}

function startForwarding(live: Live) {
  live.stopForwarding?.();
  live.stopForwarding = null;
  const ctx = context(live.state.sessionId);
  if (!ctx) return;
  const targets = live.binds;
  const root = ctx.session.worktreePath;
  if (targets.length === 0 || !existsSync(root)) return;
  const pending = new Set<string>();
  const touched = new Map<string, number | null>();
  const inflight = new Set<string>();
  let timer: NodeJS.Timeout | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, FORWARD_DEBOUNCE_MS);
  };
  const flush = () => {
    timer = null;
    if (live.state.status !== "running" && live.state.status !== "down") return pending.clear();
    const ready = new Set(
      live.state.services
        .filter((service) => service.state === "ready")
        .map((service) => composeContainer(live.state.slug, service.name)),
    );
    const paths = [
      ...new Set([...pending].map((path) => forwardedPath(path, existsSync(join(root, path))))),
    ];
    pending.clear();
    for (const batch of forwardPlan(targets, paths)) {
      if (!ready.has(batch.container)) continue;
      if (inflight.has(batch.container)) {
        for (const path of paths) pending.add(path);
        schedule();
        continue;
      }
      for (const path of paths) touched.set(path, mtimeOf(join(root, path)));
      inflight.add(batch.container);
      void touchInContainer(batch).finally(() => inflight.delete(batch.container));
    }
  };
  const echoed = (name: string) => {
    if (!touched.has(name)) return false;
    const before = touched.get(name);
    touched.delete(name);
    return before === mtimeOf(join(root, name));
  };
  try {
    const watcher = watch(root, { recursive: true, persistent: false }, (_event, filename) => {
      const name = typeof filename === "string" ? filename : null;
      if (!name || isIgnored(name) || echoed(name)) return;
      pending.add(name);
      schedule();
    });
    watcher.on("error", () => watcher.close());
    live.stopForwarding = () => {
      watcher.close();
      if (timer) clearTimeout(timer);
    };
  } catch {
    live.stopForwarding = null;
  }
}

const serviceNames = (env: ProjectEnvironment) => env.services.map((service) => service.name);

async function observe(live: Live, containers: readonly DockerContainer[]) {
  const ctx = context(live.state.sessionId);
  if (!ctx || live.restarting.size > 0 || live.state.status === "starting") return;
  const expected = serviceNames(ctx.env).filter((name) => !live.exited.has(name));
  const own = ownContainers(containers, live.state.slug);
  const observed = own.map((item) => ({
    service: item.service,
    running: item.state === "running",
  }));
  const { status, stopped } = observedStatus(expected, observed);
  if (status === "running" && live.state.status === "down") {
    update(live, { status: "running", down: undefined });
    persist(live);
    return;
  }
  if (status !== "down" && status !== "paused") return;
  for (const service of stopped) {
    if (live.state.down?.service === service) return;
    const info = own.find((item) => item.service === service);
    if (info?.exitCode === 0) {
      live.exited.add(service);
      updateServices(live, [service], { state: "exited", detail: "Finished" });
      continue;
    }
    const line = await lastLogLine(composeContainer(live.state.slug, service));
    updateServices(live, [service], { state: "failed", detail: undefined });
    update(live, { status: "down", down: downFrom(service, info?.exitCode ?? null, line) });
    persist(live);
    return;
  }
}

// Memory only feeds what's on screen; admitting a queued environment measures it again.
async function measureShown(
  since: number,
  containers: readonly DockerContainer[],
): Promise<ReadonlyMap<string, number> | null> {
  if (!isWindowLive()) return null;
  const memory = await measure();
  recordEngine(since, true, containers, memory);
  return memory;
}

async function tick(): Promise<void> {
  refreshNexAddresses();
  if (!environmentsEnabled()) return;
  await outsideJobs(reconcileOnce);
  const watched = [...envs.values()].filter((live) => ACTIVE.has(live.state.status));
  if (watched.length === 0 && queue.length === 0) return;
  const since = engineEpoch();
  if (!(await engineRunning())) {
    recordEngine(since, false);
    return;
  }
  await checkProxyPorts().catch(() => {});
  const containers = await nexContainers();
  const memory = await measureShown(since, containers);
  for (const live of watched) {
    if (memory) {
      const project = `${composeProject(live.state.slug)}-`;
      const bytes = [...memory]
        .filter(([name]) => name.startsWith(project))
        .reduce((sum, [, value]) => sum + value, 0);
      const usedGb = gbFromBytes(bytes);
      if (usedGb !== live.state.usedGb) update(live, { usedGb });
    }
    if (live.state.status === "running" || live.state.status === "down") {
      await observe(live, containers);
    }
  }
  const now = Date.now();
  const all = candidates();
  const hinted = new Set(idleToPause(all, now, IDLE_HINT_MS));
  for (const live of envs.values()) {
    const idle = hinted.has(live.state.sessionId);
    if (idle !== live.state.idle) update(live, { idle });
  }
  const after = pauseAfterMs(readPreferences().envPauseAfter);
  outsideJobs(() => {
    for (const sessionId of idleToPause(all, now, after)) {
      void pauseTaskEnvironment(sessionId, "idle", after ? Math.round(after / 60_000) : undefined);
    }
    if (queue.length > 0) void advance();
  });
}

async function reconcile(): Promise<void> {
  const stored = readStored();
  for (const [sessionId, record] of Object.entries(stored)) {
    if (sessionRepo.getById(sessionId)) continue;
    await downProject(record.slug, log).catch(() => {});
    store(sessionId, null);
  }
  const containers = await nexContainers();
  for (const session of sessionRepo.getAll()) {
    if (!session.envSlug) continue;
    const live = liveFor(session.id);
    const ctx = context(session.id);
    if (!live || !ctx) continue;
    const own = ownContainers(containers, session.envSlug);
    const observed = observedStatus(
      serviceNames(ctx.env),
      own.map((item) => ({ service: item.service, running: item.state === "running" })),
    );
    const record = stored[session.id];
    const { status, pausedReason } = reconciledStatus(record, observed.status);
    live.env = ctx.env;
    const running = new Set(
      own.filter((item) => item.state === "running").map((item) => item.service),
    );
    update(live, {
      status,
      services: initialServices(
        ctx.env,
        session.envSlug,
        "stopped",
        addressOptions(live.entry),
      ).map((service) => ({ ...service, state: running.has(service.name) ? "ready" : "stopped" })),
      steps: [],
      readyMs: record?.readyMs,
      ...(status === "paused"
        ? {
            pausedAt: record?.pausedAt ?? Date.now(),
            pausedReason,
            idleMinutes: record?.idleMinutes,
          }
        : {}),
      ...(status === "failed" ? { error: record?.error } : {}),
    });
    live.fresh = status === "failed";
    persist(live);
    if (status === "running" || status === "down") {
      const prepared = await prepareProject(
        {
          slug: session.envSlug,
          env: ctx.env,
          projectPath: ctx.project.path,
          worktreePath: session.worktreePath,
        },
        log,
      ).catch(() => null);
      if (prepared) {
        live.entry = prepared.entry;
        live.binds = prepared.binds;
      }
      startForwarding(live);
      if (status === "down") await observe(live, containers);
    }
  }
}

async function resolveUpstream(container: string, port: number) {
  return publishedPort(container, port);
}

export async function initTaskEnvironments(): Promise<void> {
  if (started) return;
  started = true;
  configureProxy({ resolve: resolveUpstream, log });
  onProxyChange(followProxy);
  onNexAddressesChange(followProxy);
  void startNexDns(log);
  registerSpawnSource("environment", (context) => {
    const note = taskEnvironmentNote(context.session.id);
    return note ? { note, env: agentDockerEnv() } : null;
  });
  onAgentActivity((sessionId, state) => {
    if (state === "running") agentRunning.add(sessionId);
    else agentRunning.delete(sessionId);
    touch(sessionId);
    if (state !== "running" || !environmentsEnabled()) return;
    const live = liveFor(sessionId);
    if (live && startsByItself(live.state, turnedOff(sessionId))) startTaskEnvironment(sessionId);
  });
  setInterval(
    () =>
      void runJob({ key: "environments:tick", kind: "upkeep", tier: windowTier, run: tick }).catch(
        () => {},
      ),
    POLL_MS,
  );
  await reconcileOnce();
}

let reconciled = false;

async function reconcileOnce(): Promise<void> {
  if (reconciled || !environmentsEnabled() || !(await engineRunning())) return;
  reconciled = true;
  await reconcile();
}
