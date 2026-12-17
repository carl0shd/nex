import { statSync } from "fs";
import { createTerminalForSession } from "@native/agents/agent-terminal";
import { onAgentActivity } from "@native/agents/agent-runner";
import { registerSpawnSource } from "@native/agents/spawn-plan";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { Session, Terminal } from "@native/db/types";
import { runJob } from "@native/jobs/jobs";
import { outsideJobs } from "@native/jobs/qos";
import { windowTier } from "@native/jobs/tiers";
import { readPreferences } from "@native/main/preferences";
import { run } from "./cli";
import { composeRun, composeShellCommand, dockerEngine, dockerRun } from "./docker";
import { envCommandSteps, onEnvCommands } from "./env-command-tracker";
import { isBuilding } from "./env-commands";
import { log } from "./env-log";
import { envInstance } from "./instance";
import { nexAddressesOn, onNexAddressesChange, refreshNexAddresses, startNexDns } from "./nex-dns";
import {
  COMPOSE_PROJECT_LABEL,
  DOCKER_PS_FORMAT,
  observedServices,
  parseComposePorts,
  reachedDirectly,
  observedStatus,
  ownerOf,
  parseContainers,
  parseCwds,
  parseListeners,
  processesOf,
  projectsOf,
  proxyTaskOf,
  upstreamOf,
  type ComposePorts,
  type ObservedContainer,
  type ObservedProcess,
  type ObservedService,
  type ObservedTask,
  type Worktree,
} from "./observed";
import {
  blockedPorts,
  checkProxyPorts,
  configureProxy,
  forgetAddresses,
  onProxyChange,
  proxyEntryPort,
  setProxyTasks,
} from "./proxy";
import {
  agentEnvironmentNote,
  idleToPause,
  pauseAfterMs,
  slugSource,
  taskSlug,
  type IdleCandidate,
} from "./task-env-plan";
import type {
  EnvLogSection,
  TaskEnvDown,
  TaskEnvPause,
  TaskEnvService,
  TaskEnvState,
  TaskEnvStatus,
} from "./types";

const POLL_MS = 4_000;
const SOON_MS = 800;
const IDLE_HINT_MS = 5 * 60_000;
const STOP_TIMEOUT_MS = 2 * 60_000;
const COMPOSE_CONFIG_TIMEOUT_MS = 10_000;
const DOWN_TIMEOUT_MS = 5 * 60_000;
const FIX_LOG_LINES = 60;
const VIEW_LOG_LINES = 300;
const LSOF = "/usr/sbin/lsof";
const DOCKER_ALLOW = [
  "Bash(docker compose *)",
  "Bash(docker exec *)",
  "Bash(docker logs *)",
  "Bash(docker ps *)",
];

interface Live {
  state: TaskEnvState;
  services: ObservedService[];
  containers: ObservedContainer[];
  projects: string[];
  downLines: Map<string, string>;
}

const envs = new Map<string, Live>();
const listeners = new Set<(state: TaskEnvState) => void>();
const agentRunning = new Set<string>();
const lastActive = new Map<string, number>();
const pausedBy = new Map<string, { reason: TaskEnvPause; at: number; minutes?: number }>();
const acting = new Map<string, TaskEnvStatus>();
let viewing: string | null = null;
let started = false;
let soon: ReturnType<typeof setTimeout> | null = null;

export function onTaskEnvironment(listener: (state: TaskEnvState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const taskEnvironments = (): TaskEnvState[] => [...envs.values()].map((live) => live.state);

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

const composeProjectName = (slug: string) => `${envInstance().prefix}-${slug}`;

const hasEnvironment = (session: Session | null): session is Session =>
  Boolean(session && session.kind === "worktree" && session.worktreePath);

function emptyState(session: Session): TaskEnvState {
  return {
    sessionId: session.id,
    projectId: session.projectId,
    slug: ensureSlug(session),
    status: "none",
    services: [],
    steps: [],
    lastActiveAt: lastActive.get(session.id) ?? Date.now(),
    idle: false,
  };
}

function publish(state: TaskEnvState) {
  for (const listener of listeners) listener(state);
}

function routeAddresses() {
  const tasks = [...envs.values()]
    .filter((live) => live.services.length > 0)
    .map((live) =>
      proxyTaskOf(
        live.state.slug,
        live.services,
        live.state.status === "paused",
        live.state.startedAt ?? 0,
      ),
    );
  const viewed = viewing ? (envs.get(viewing)?.state.slug ?? null) : null;
  void setProxyTasks(tasks, viewed);
}

function resolveUpstream(key: string, port: number) {
  for (const live of envs.values()) {
    const found = upstreamOf(live.services, key, port);
    if (found) return Promise.resolve(found);
  }
  return Promise.resolve(null);
}

function worktrees(): { list: Worktree[]; sessions: Map<string, Session> } {
  const sessions = new Map(
    sessionRepo
      .getAll()
      .filter(hasEnvironment)
      .map((session) => [session.id, session]),
  );
  const list = [...sessions.values()].map((session) => ({
    sessionId: session.id,
    path: session.worktreePath,
  }));
  return { list, sessions };
}

async function listContainers(): Promise<ObservedContainer[] | null> {
  const result = await dockerRun([
    "ps",
    "--all",
    "--filter",
    `label=${COMPOSE_PROJECT_LABEL}`,
    "--format",
    DOCKER_PS_FORMAT,
  ]);
  return result.code === 0 ? parseContainers(result.stdout) : null;
}

async function listProcesses(list: readonly Worktree[]): Promise<ObservedProcess[]> {
  if (list.length === 0) return [];
  const listening = await run(LSOF, ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcn"], {
    timeoutMs: 5_000,
  });
  const listeners = parseListeners(listening.stdout).filter((item) => item.pid !== process.pid);
  const pids = [...new Set(listeners.map((item) => item.pid))];
  if (pids.length === 0) return [];
  const [cwdOut, argsOut] = await Promise.all([
    run(LSOF, ["-a", "-d", "cwd", "-p", pids.join(","), "-Fpn"], { timeoutMs: 5_000 }),
    run("/bin/ps", ["-o", "pid=,args=", "-p", pids.join(",")], { timeoutMs: 5_000 }),
  ]);
  const cwds = new Map(
    [...parseCwds(cwdOut.stdout)].filter(([, cwd]) => ownerOf(cwd, list) !== null),
  );
  const args = new Map(
    argsOut.stdout
      .split("\n")
      .map((line) => /^\s*(\d+)\s+(.*)$/.exec(line))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => [Number(match[1]), match[2] ?? ""] as const),
  );
  return processesOf(listeners, cwds, args);
}

function nextStatus(live: Live | undefined, observed: TaskEnvStatus, sessionId: string) {
  const paused = pausedBy.get(sessionId);
  if (observed === "paused") {
    return {
      status: observed,
      pausedAt: paused?.at ?? live?.state.pausedAt ?? Date.now(),
      pausedReason: paused?.reason,
      idleMinutes: paused?.minutes,
    };
  }
  if (observed !== "none") pausedBy.delete(sessionId);
  return { status: observed, pausedAt: undefined, pausedReason: undefined, idleMinutes: undefined };
}

async function downOf(
  live: Live,
  services: readonly ObservedService[],
): Promise<TaskEnvDown | undefined> {
  const failed = services.find((service) => service.state === "failed");
  if (!failed) return undefined;
  const container = live.containers.find(
    (item) => `${item.project}/${item.service}` === failed.key,
  );
  let line = live.downLines.get(failed.key);
  if (line === undefined && container) {
    const result = await dockerRun(["logs", "--tail", "1", container.name]);
    line = `${result.stdout}\n${result.stderr}`.trim().split("\n").at(-1)?.trim() ?? "";
    live.downLines.set(failed.key, line);
  }
  return {
    service: failed.name,
    code: container?.exitCode ?? null,
    line: line ?? failed.detail ?? "",
  };
}

const publicService = ({
  key: _key,
  role: _role,
  upstreams: _upstreams,
  web: _web,
  forwardable: _forwardable,
  ...service
}: ObservedService): TaskEnvService => service;

const declaredPorts = new Map<string, { stamp: string; ports: ComposePorts }>();

const modifiedAt = (file: string) => {
  try {
    return String(statSync(file).mtimeMs);
  } catch {
    return "missing";
  }
};

async function composePortsOf(
  containers: readonly ObservedContainer[],
): Promise<Map<string, ComposePorts>> {
  const firstByProject = new Map<string, ObservedContainer>();
  for (const container of containers) {
    if (container.configFiles[0] && !firstByProject.has(container.project)) {
      firstByProject.set(container.project, container);
    }
  }
  for (const project of declaredPorts.keys()) {
    if (!firstByProject.has(project)) declaredPorts.delete(project);
  }
  const result = new Map<string, ComposePorts>();
  await Promise.all(
    [...firstByProject].map(async ([project, container]) => {
      const file = container.configFiles[0] as string;
      const stamp = `${file}:${modifiedAt(file)}`;
      const cached = declaredPorts.get(project);
      if (cached?.stamp === stamp) return void result.set(project, cached.ports);
      const config = await composeRun(
        [
          "-p",
          project,
          "--project-directory",
          container.workingDir,
          "-f",
          file,
          "config",
          "--format",
          "json",
          "--no-env-resolution",
          "--no-path-resolution",
        ],
        { timeoutMs: COMPOSE_CONFIG_TIMEOUT_MS },
      );
      const ports = config.code === 0 ? parseComposePorts(config.stdout) : new Map();
      declaredPorts.set(project, { stamp, ports });
      result.set(project, ports);
    }),
  );
  return result;
}

const containerIps = new Map<string, string>();

async function ipsOf(names: readonly string[]): Promise<ReadonlyMap<string, string>> {
  for (const name of containerIps.keys()) if (!names.includes(name)) containerIps.delete(name);
  const missing = names.filter((name) => !containerIps.has(name));
  if (missing.length > 0) {
    const result = await dockerRun([
      "inspect",
      "--format",
      "{{.Name}} {{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}",
      ...missing,
    ]);
    for (const line of result.stdout.split("\n")) {
      const [name = "", ...ips] = line.trim().split(/\s+/);
      const ip = ips.find(Boolean);
      if (name && ip) containerIps.set(name.replace(/^\//, ""), ip);
    }
  }
  return containerIps;
}

async function withDirectRoutes(
  containers: readonly ObservedContainer[],
): Promise<ObservedContainer[]> {
  const running = containers.filter((container) => container.state === "running");
  const ips = await ipsOf(running.map((container) => container.name));
  return containers.map((container) => {
    const ip = container.state === "running" ? ips.get(container.name) : undefined;
    return ip ? reachedDirectly(container, ip) : container;
  });
}

async function observeAll(): Promise<void> {
  refreshNexAddresses();
  const engine = await dockerEngine();
  const { list, sessions } = worktrees();
  const [containers, processes] = await Promise.all([
    engine?.running ? listContainers() : Promise.resolve([]),
    listProcesses(list),
  ]);
  const byTask = new Map<string, ObservedTask>();
  const taskOf = (sessionId: string) => {
    let task = byTask.get(sessionId);
    if (!task) byTask.set(sessionId, (task = { containers: [], processes: [] }));
    return task;
  };
  const owned = (containers ?? []).flatMap((container) => {
    const owner = ownerOf(container.workingDir, list);
    return owner ? [{ owner, container }] : [];
  });
  const reached = engine?.reachesContainers
    ? await withDirectRoutes(owned.map((item) => item.container))
    : owned.map((item) => item.container);
  owned.forEach(({ owner }, index) => {
    const container = reached[index];
    if (container) taskOf(owner).containers.push(container);
  });
  for (const item of processes) {
    const owner = ownerOf(item.cwd, list);
    if (owner) taskOf(owner).processes.push(item);
  }
  for (const sessionId of envs.keys()) {
    if (!sessions.has(sessionId)) envs.delete(sessionId);
  }
  const compose = await composePortsOf(reached);
  const blocked = blockedPorts();
  for (const [sessionId, session] of sessions) {
    const task = byTask.get(sessionId) ?? { containers: [], processes: [] };
    const previous = envs.get(sessionId);
    if (!previous && task.containers.length === 0 && task.processes.length === 0) {
      if (envCommandSteps(sessionId).length === 0) continue;
    }
    const base = previous?.state ?? emptyState(session);
    const services = observedServices(
      task,
      {
        slug: base.slug,
        port: proxyEntryPort(),
        nex: nexAddressesOn(),
      },
      compose,
    );
    const steps = envCommandSteps(sessionId);
    const observed = acting.get(sessionId) ?? observedStatus(services, isBuilding(steps));
    const live: Live = previous ?? {
      state: base,
      services: [],
      containers: [],
      projects: [],
      downLines: new Map(),
    };
    live.services = services;
    live.containers = task.containers;
    live.projects = projectsOf(task);
    for (const key of live.downLines.keys()) {
      if (!services.some((service) => service.key === key && service.state === "failed")) {
        live.downLines.delete(key);
      }
    }
    const forwarded = new Map(
      services.flatMap((service) =>
        service.forwardable.map((port) => [port.host, service.name] as const),
      ),
    );
    const mine = blocked.flatMap((item) => {
      const service = forwarded.get(item.port);
      return service ? [{ ...item, service }] : [];
    });
    const status = nextStatus(previous, observed, sessionId);
    const wasUp = base.status === "running" || base.status === "down";
    const isUp = status.status === "running" || status.status === "down";
    const next: TaskEnvState = {
      ...base,
      ...status,
      services: services.map(publicService),
      steps: steps.map(({ label, command, state }) => ({ label, command, state })),
      down:
        status.status === "down" || status.status === "failed"
          ? await downOf(live, services)
          : undefined,
      blockedPorts: mine.length > 0 ? mine : undefined,
      startedAt: isUp && !wasUp ? Date.now() : base.startedAt,
      error:
        status.status === "failed"
          ? services.find((item) => item.state === "failed")?.detail
          : undefined,
    };
    envs.set(sessionId, live);
    if (JSON.stringify(next) !== JSON.stringify(live.state) || !previous) {
      live.state = next;
      publish(next);
    }
  }
  routeAddresses();
}

async function pauseIdle(): Promise<void> {
  const now = Date.now();
  const candidates: IdleCandidate[] = [...envs.values()]
    .filter((live) => live.projects.length > 0)
    .map((live) => ({
      sessionId: live.state.sessionId,
      status: live.state.status,
      lastActiveAt: lastActive.get(live.state.sessionId) ?? live.state.lastActiveAt,
      viewing: viewing === live.state.sessionId,
      agentRunning: agentRunning.has(live.state.sessionId),
    }));
  const hinted = new Set(idleToPause(candidates, now, IDLE_HINT_MS));
  for (const live of envs.values()) {
    const idle = hinted.has(live.state.sessionId);
    if (idle !== live.state.idle) {
      live.state = { ...live.state, idle };
      publish(live.state);
    }
  }
  const after = pauseAfterMs(readPreferences().envPauseAfter);
  for (const sessionId of idleToPause(candidates, now, after)) {
    await pauseTaskEnvironment(sessionId, "idle", after ? Math.round(after / 60_000) : undefined);
  }
}

async function tick(): Promise<void> {
  await checkProxyPorts().catch(() => {});
  await observeAll();
  await pauseIdle();
}

const runTick = () =>
  runJob({ key: "environments:tick", kind: "upkeep", tier: windowTier, run: tick }).catch(() => {});

function tickSoon() {
  if (soon) return;
  soon = setTimeout(() => {
    soon = null;
    void runTick();
  }, SOON_MS);
}

function own(sessionId: string): { live: Live; projects: string[] } | null {
  const live = envs.get(sessionId);
  const session = sessionRepo.getById(sessionId);
  if (!live || !hasEnvironment(session)) return null;
  const list = [{ sessionId, path: session.worktreePath }];
  const projects = live.projects.filter((project) =>
    live.containers.some(
      (container) =>
        container.project === project && ownerOf(container.workingDir, list) === sessionId,
    ),
  );
  return { live, projects };
}

async function whileActing<T>(
  sessionId: string,
  live: Live,
  status: TaskEnvStatus,
  work: () => Promise<T>,
): Promise<T> {
  acting.set(sessionId, status);
  live.state = { ...live.state, ...nextStatus(live, status, sessionId) };
  publish(live.state);
  try {
    return await work();
  } finally {
    acting.delete(sessionId);
    tickSoon();
  }
}

export async function startTaskEnvironment(sessionId: string): Promise<TaskEnvState | null> {
  const found = own(sessionId);
  if (!found || found.projects.length === 0) return null;
  pausedBy.delete(sessionId);
  touch(sessionId);
  await whileActing(sessionId, found.live, "starting", async () => {
    for (const project of found.projects) {
      log(`Resuming ${project}`);
      await composeRun(["-p", project, "start"], { log, timeoutMs: STOP_TIMEOUT_MS });
    }
  });
  return found.live.state;
}

export async function pauseTaskEnvironment(
  sessionId: string,
  reason: TaskEnvPause = "you",
  idleMinutes?: number,
): Promise<void> {
  const found = own(sessionId);
  if (!found || found.projects.length === 0) return;
  pausedBy.set(sessionId, { reason, at: Date.now(), minutes: idleMinutes });
  await whileActing(sessionId, found.live, "paused", async () => {
    for (const project of found.projects) {
      log(`Pausing ${project}`);
      await outsideJobs(() =>
        composeRun(["-p", project, "stop", "--timeout", "30"], { log, timeoutMs: STOP_TIMEOUT_MS }),
      );
    }
  });
  forgetAddresses();
}

export async function restartTaskEnvironment(sessionId: string, service?: string): Promise<void> {
  const found = own(sessionId);
  if (!found) return;
  const target = service
    ? found.live.containers.find(
        (container) =>
          found.projects.includes(container.project) &&
          (container.service === service ||
            `${container.project}-${container.service}` === service),
      )
    : undefined;
  if (service && !target) return;
  const runs = target
    ? [["-p", target.project, "restart", target.service]]
    : found.projects.map((project) => ["-p", project, "restart"]);
  await whileActing(sessionId, found.live, "starting", async () => {
    for (const args of runs) await composeRun(args, { log, timeoutMs: STOP_TIMEOUT_MS });
  });
  forgetAddresses();
}

export async function deleteTaskEnvironment(sessionId: string): Promise<void> {
  const found = own(sessionId);
  const slug = found?.live.state.slug ?? sessionRepo.getById(sessionId)?.envSlug;
  envs.delete(sessionId);
  pausedBy.delete(sessionId);
  routeAddresses();
  if (!found || found.projects.length === 0) return;
  if (slug) deletingSlugs.add(slug);
  try {
    for (const project of found.projects) {
      log(`Removing ${project}`);
      await composeRun(["-p", project, "down", "--volumes", "--remove-orphans", "--rmi", "local"], {
        log,
        timeoutMs: DOWN_TIMEOUT_MS,
      }).catch(() => {});
    }
  } finally {
    if (slug) deletingSlugs.delete(slug);
  }
}

export function forgetProjectEnvironments(projectId: string): void {
  for (const live of [...envs.values()]) {
    if (live.state.projectId !== projectId) continue;
    envs.delete(live.state.sessionId);
    publish({ ...live.state, status: "none", services: [] });
  }
  routeAddresses();
}

function touch(sessionId: string) {
  lastActive.set(sessionId, Date.now());
  const live = envs.get(sessionId);
  if (live?.state.idle) {
    live.state = { ...live.state, idle: false, lastActiveAt: Date.now() };
    publish(live.state);
  }
}

export function viewTaskEnvironment(sessionId: string | null): void {
  if (viewing && viewing !== sessionId) touch(viewing);
  viewing = sessionId;
  if (sessionId) touch(sessionId);
  routeAddresses();
}

export function openTaskEnvironmentLogs(sessionId: string, service?: string): Terminal | null {
  const found = own(sessionId);
  const project = found?.projects[0];
  if (!found || !project) return null;
  const name = service ? `${service} logs` : "Logs";
  const existing = terminalRepo
    .getBySession(sessionId)
    .find((terminal) => terminal.type === "shell" && terminal.name === name);
  if (existing) return existing;
  const container = service
    ? found.live.containers.find((item) => item.service === service)
    : undefined;
  if (service && !container) return null;
  return createTerminalForSession({
    sessionId,
    type: "shell",
    name,
    runCommand: composeShellCommand([
      "-p",
      container?.project ?? project,
      "logs",
      "--follow",
      "--tail",
      service ? "200" : "50",
      ...(container ? [container.service] : []),
    ]),
  });
}

async function failureLogs(sessionId: string, lines: number): Promise<EnvLogSection[]> {
  const live = envs.get(sessionId);
  if (!live) return [];
  const failed = live.services.filter((service) => service.state === "failed");
  const sections: EnvLogSection[] = [];
  for (const service of failed) {
    const container = live.containers.find(
      (item) => `${item.project}/${item.service}` === service.key,
    );
    if (!container) continue;
    const result = await dockerRun(["logs", "--tail", String(lines), container.name]);
    sections.push({
      services: [service.name],
      detail: service.detail ?? "Stopped",
      lines: `${result.stdout}${result.stderr}`.split("\n").filter((line) => line.trim()),
    });
  }
  return sections;
}

export async function taskEnvironmentProblem(sessionId: string): Promise<string | null> {
  const live = envs.get(sessionId);
  const sections = await failureLogs(sessionId, FIX_LOG_LINES);
  if (!live || sections.length === 0) return null;
  return [
    `Part of this task's environment stopped working (${live.state.slug}). Find out why and fix it in this worktree, then start it again.`,
    ...sections.map(
      (section) =>
        `\n${section.services.join(", ")}: ${section.detail}\n\`\`\`\n${section.lines.join("\n")}\n\`\`\``,
    ),
  ].join("\n");
}

export const taskEnvironmentFailureLog = (sessionId: string) =>
  failureLogs(sessionId, VIEW_LOG_LINES);

export function taskEnvironmentNote(sessionId: string): string | null {
  const session = sessionRepo.getById(sessionId);
  if (!hasEnvironment(session)) return null;
  return agentEnvironmentNote(composeProjectName(ensureSlug(session)), session.worktreePath);
}

export async function initTaskEnvironments(): Promise<void> {
  if (started) return;
  started = true;
  configureProxy({ resolve: resolveUpstream, log });
  onProxyChange(tickSoon);
  onNexAddressesChange(tickSoon);
  void startNexDns(log);
  registerSpawnSource("environment", (context) => {
    const note = taskEnvironmentNote(context.session.id);
    return note ? { note, allow: DOCKER_ALLOW } : null;
  });
  onAgentActivity((sessionId, state) => {
    if (state === "running") agentRunning.add(sessionId);
    else agentRunning.delete(sessionId);
    touch(sessionId);
    if (state === "running" && pausedBy.get(sessionId)?.reason === "idle") {
      void startTaskEnvironment(sessionId);
    }
  });
  onEnvCommands(tickSoon);
  setInterval(() => void runTick(), POLL_MS);
  await runTick();
}
