import { is } from "@electron-toolkit/utils";
import { randomBytes, randomInt } from "crypto";
import type { Server } from "http";
import { hostname } from "os";
import { join } from "path";
import { pendingPermissions } from "@native/agents/permissions";
import * as agentAccountRepo from "@native/db/repositories/agent-account.repo";
import * as agentRepo from "@native/db/repositories/agent.repo";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import { pageFrame } from "@native/browser/agent-browser";
import { envInstance } from "@native/environments/instance";
import { taskEnvironments } from "@native/environments/task-env";
import { addBroadcastSink } from "@native/ipc/broadcast";
import { invokeHandler, registeredChannels } from "@native/ipc/registry";
import { getNexDir } from "@native/paths";
import { mobileChannels, type GuardContext } from "./allowlist";
import { createBridge, type PhoneHandlers } from "./bridge";
import { createDevice, deviceForToken, listDevices, removeDevice, touchDevice } from "./devices";
import { deviceNameFromAgent, type MobilePush } from "./devices-model";
import {
  appHosts,
  appOrigins,
  isHttps,
  localAddress,
  previewOriginFor,
  publicAddress,
} from "./hosts";
import {
  checkCode,
  isLocked,
  rotateIfDue,
  startPairing,
  type PairingCarry,
  type PairingState,
} from "./pairing";
import { createPreviewServer, type PreviewServer, type PreviewServerDeps } from "./preview";
import { initPush, pushPublicKey, subscribePush, unsubscribePush } from "./push";
import { createPreviewAccess } from "./preview-access";
import { PREVIEWABLE_STATES, previewServices } from "./preview-paths";
import { createMobileServer, listenLoopback, type MobileServerDeps } from "./server";
import { resolveInside } from "./files";
import { serveStatic } from "./static";
import { ensureServe, findTailscale, tailscaleStatus } from "./tailscale";
import type { MobileStatus, MobileTailscale } from "./types";

export type { MobileStatus } from "./types";

interface TailscaleView {
  state: MobileTailscale;
  dnsName: string | null;
  hostName: string | null;
  enableUrl: string | null;
}

const PORT_STEPS = [0, 2, 4];
const TAILSCALE_RETRY_MS = 30_000;
const FRAME_WIDTH = 1280;

let server: Server | null = null;
let port: number | null = null;
let previewServer: PreviewServer | null = null;
let previewPort: number | null = null;
let previewServed: Promise<void> | null = null;
let pairing: PairingState | null = null;
let carry: PairingCarry = { failures: [] };
let timer: NodeJS.Timeout | null = null;
let tailscale: TailscaleView = {
  state: "checking",
  dnsName: null,
  hostName: null,
  enableUrl: null,
};
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let retry: NodeJS.Timeout | null = null;
let queue: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

const RENDERER_ROOT = join(__dirname, "../renderer");
const devServer = is.dev ? process.env["ELECTRON_RENDERER_URL"] : undefined;

const portCandidates = () => PORT_STEPS.map((step) => envInstance().mobilePort + step);
const servePort = () => envInstance().mobileServePorts.app;
const previewServePort = () => envInstance().mobileServePorts.preview;
const previewAccess = createPreviewAccess(Date.now, () => randomBytes(32).toString("base64url"));
const changed = () => {
  for (const listener of listeners) listener();
};

function serial<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

export function onMobileChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function addressOptions() {
  return {
    port: port ?? envInstance().mobilePort,
    dnsName: tailscale.dnsName,
    servePort: servePort(),
  };
}

function previewOptions() {
  return {
    port: previewPort ?? envInstance().mobilePort + 1,
    dnsName: tailscale.dnsName,
    servePort: previewServePort(),
  };
}

function quickCommandNames(
  sessions: readonly { id: string; kind: string; projectId: string }[],
  projects: readonly { id: string; quickCommands: readonly { name: string }[] }[],
): Map<string, string[]> {
  const byProject = new Map(projects.map((project) => [project.id, project.quickCommands]));
  return new Map(
    sessions
      .filter((session) => session.kind !== "chat")
      .map((session) => [
        session.id,
        (byProject.get(session.projectId) ?? []).map((command) => command.name),
      ]),
  );
}

function guardContext(): GuardContext {
  const sessions = [...sessionRepo.getAll(), ...sessionRepo.getArchived()];
  const projects = projectRepo.getAll();
  const ids = <T extends { id: string }>(items: readonly T[]) =>
    new Set(items.map((item) => item.id));
  return {
    sessionIds: ids(sessions),
    terminalIds: ids(terminalRepo.getAll()),
    projectIds: ids(projects),
    worktreePaths: new Set(sessions.map((session) => session.worktreePath).filter(Boolean)),
    projectPaths: new Set(projects.map((project) => project.path)),
    workspaceIds: ids(workspaceRepo.getAllWithPersonal()),
    agentIds: ids(agentRepo.getAll()),
    accountIds: ids(agentAccountRepo.getAll()),
    savedAgentIds: ids(savedAgentRepo.getAll()),
    permissionTools: new Map(pendingPermissions().map((request) => [request.id, request.tool])),
    quickCommands: quickCommandNames(sessions, projects),
    envServices: new Map(
      taskEnvironments().map((env) => [env.sessionId, env.services.map((item) => item.name)]),
    ),
  };
}

function previewTask(sessionId: string) {
  const env = taskEnvironments().find((item) => item.sessionId === sessionId);
  if (!env || !PREVIEWABLE_STATES.has(env.status)) return null;
  return { slug: env.slug, services: previewServices(env.slug, env.services) };
}

const phone: PhoneHandlers = {
  mobilePreviewTicket: async (device, [sessionId]) => {
    if (previewPort === null) throw new Error("The phone preview isn't running on your Mac");
    await servePreview();
    return { ticket: previewAccess.issue(device.id, sessionId as string) };
  },
  mobileBrowserFrame: (_device, [sessionId]) => pageFrame(sessionId as string, FRAME_WIDTH),
  mobilePushKey: async () => pushPublicKey(),
  mobilePushSubscribe: async (device, [push]) => subscribePush(device.id, push as MobilePush),
  mobilePushUnsubscribe: async (device) => unsubscribePush(device.id),
};

const bridge = createBridge({
  invoke: invokeHandler,
  guardContext,
  phone,
  onClientsChanged: changed,
});
addBroadcastSink(bridge.publish);

const macName = () => tailscale.hostName ?? hostname().replace(/\.local$/i, "");

function pair(code: string, userAgent: string): ReturnType<MobileServerDeps["pair"]> {
  if (!pairing) return { error: "closed" };
  const result = checkCode(pairing, code, Date.now(), randomInt);
  pairing = result.state;
  carry = { failures: result.state.failures, lockedUntil: result.state.lockedUntil };
  schedule();
  if (!result.ok) {
    changed();
    return { error: result.error };
  }
  const names = listDevices().map((device) => device.name);
  const created = createDevice(deviceNameFromAgent(userAgent, names));
  changed();
  return created;
}

const deps: MobileServerDeps = {
  origins: () => appOrigins(addressOptions()),
  hosts: () => appHosts(addressOptions()),
  dnsName: () => tailscale.dnsName,
  hostName: macName,
  pair,
  deviceFor: deviceForToken,
  touch: (id) => {
    if (touchDevice(id)) changed();
  },
  forget: (id) => void disconnectDevice(id),
  staticFile: (path) => serveStatic(RENDERER_ROOT, path),
  devProxy: devServer ? { target: devServer } : undefined,
  nexFile: (path) => resolveInside(getNexDir(), path),
  onUpgrade: (request, socket, head, device) => bridge.upgrade(request, socket, head, device),
  previewOrigin: (host, tailnet) =>
    previewPort === null ? null : previewOriginFor(host, previewOptions(), tailnet),
  frameOrigins: () => (previewPort === null ? [] : appOrigins(previewOptions())),
};

const previewDeps: PreviewServerDeps = {
  hosts: () => appHosts(previewOptions()),
  previewOrigins: () => appOrigins(previewOptions()),
  appOrigins: () => appOrigins(addressOptions()),
  secure: (host) => isHttps(host, tailscale.dnsName),
  access: previewAccess,
  deviceExists: (id) => listDevices().some((device) => device.id === id),
  task: previewTask,
};

function serveProblem(result: Awaited<ReturnType<typeof ensureServe>>): string | null {
  if (result === "ok") return null;
  if (result === "busy") return "Another site already uses this Mac's Tailscale address for pages";
  if (typeof result === "object")
    return "Turn on HTTPS certificates in Tailscale to see task pages";
  return "Tailscale couldn't share task pages from your Mac";
}

function servePreview(): Promise<void> {
  const bin = findTailscale();
  if (!bin || tailscale.state !== "ready" || !tailscale.dnsName || previewPort === null) {
    return Promise.resolve();
  }
  previewServed ??= ensureServe(bin, {
    dnsName: tailscale.dnsName,
    httpsPort: previewServePort(),
    target: localAddress(previewPort),
    ownTargets: portCandidates().map((candidate) => localAddress(candidate + 1)),
  }).then((result) => {
    const problem = serveProblem(result);
    if (problem) throw new Error(problem);
  });
  const serving = previewServed;
  return serving.catch((error: unknown) => {
    if (previewServed === serving) previewServed = null;
    throw error;
  });
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!pairing) return;
  const now = Date.now();
  const next = isLocked(carry, now)
    ? Math.min(pairing.expiresAt, carry.lockedUntil!)
    : pairing.expiresAt;
  timer = setTimeout(
    () => {
      if (pairing) pairing = rotateIfDue(pairing, Date.now(), randomInt);
      schedule();
      changed();
    },
    Math.max(next - now, 0) + 50,
  );
}

const wanted = () => pairing !== null || listDevices().length > 0;

async function startListener(): Promise<void> {
  const created = createMobileServer(deps);
  try {
    port = await listenLoopback(created, portCandidates(), (candidate) => [
      candidate,
      candidate + 1,
    ]);
    server = created;
  } catch (error) {
    console.warn("The phone connection couldn't start:", error);
    port = null;
    return;
  }
  await startPreview(port + 1);
}

async function startPreview(candidate: number): Promise<void> {
  const created = createPreviewServer(previewDeps);
  try {
    previewPort = await listenLoopback(created, [candidate]);
    previewServer = created;
  } catch (error) {
    console.warn("The phone preview couldn't start:", error);
    previewPort = null;
  }
}

function closeServer(closing: Server | null): Promise<void> {
  if (!closing) return Promise.resolve();
  return new Promise((resolve) => {
    closing.close(() => resolve());
    closing.closeAllConnections();
  });
}

function stopRetry() {
  if (retry) clearTimeout(retry);
  retry = null;
}

async function stopListener(): Promise<void> {
  stopRetry();
  const closing = [server, previewServer];
  previewServer?.closeDeviceSockets();
  server = null;
  port = null;
  previewServer = null;
  previewPort = null;
  previewServed = null;
  previewAccess.clear();
  bridge.closeAll();
  await Promise.all(closing.map(closeServer));
}

async function syncListener(): Promise<void> {
  if (wanted() && !server) await startListener();
  else if (!wanted() && server) await stopListener();
}

async function readTailscale(): Promise<TailscaleView> {
  const none = { dnsName: null, hostName: null, enableUrl: null };
  const bin = findTailscale();
  if (!bin) return { state: "missing", ...none };
  const status = await tailscaleStatus(bin);
  if (status.state !== "running" || !status.dnsName) {
    return { state: status.state === "running" ? "stopped" : status.state, ...none };
  }
  const found = { dnsName: status.dnsName, hostName: status.hostName, enableUrl: null };
  if (port === null) return { state: "failed", ...found };
  const result = await ensureServe(bin, {
    dnsName: status.dnsName,
    httpsPort: servePort(),
    target: localAddress(port),
    ownTargets: portCandidates().map(localAddress),
  });
  if (typeof result === "object")
    return { ...found, state: "needsHttps", enableUrl: result.needsHttps };
  return { ...found, state: result === "ok" ? "ready" : result };
}

// Tailscale may come up after Nex does, so a paired phone keeps being retried until it's ready.
function scheduleRetry() {
  stopRetry();
  if (!server || tailscale.state === "ready") return;
  retry = setTimeout(() => void refreshTailscale(), TAILSCALE_RETRY_MS);
}

function refreshTailscale(): Promise<void> {
  if (refreshing) {
    refreshAgain = true;
    return refreshing;
  }
  refreshing = readTailscale()
    .catch((error: unknown) => {
      console.warn("Couldn't read Tailscale:", error);
      return { state: "failed", dnsName: null, hostName: null, enableUrl: null } as TailscaleView;
    })
    .then((view) => {
      tailscale = view;
      changed();
    })
    .finally(() => {
      refreshing = null;
      if (!refreshAgain) return scheduleRetry();
      refreshAgain = false;
      void refreshTailscale();
    });
  return refreshing;
}

export function mobileStatus(): MobileStatus {
  const now = Date.now();
  if (pairing) pairing = rotateIfDue(pairing, now, randomInt);
  const locked = isLocked(carry, now);
  const showCode = pairing !== null && !locked;
  const connected = bridge.connectedDeviceIds();
  return {
    tailscale: tailscale.state,
    address:
      tailscale.state === "ready" && tailscale.dnsName
        ? publicAddress(tailscale.dnsName, servePort())
        : null,
    localAddress: localAddress(port ?? envInstance().mobilePort),
    listening: port !== null,
    hostName: tailscale.hostName,
    enableUrl: tailscale.enableUrl,
    code: showCode ? pairing!.code : null,
    codeExpiresAt: showCode ? pairing!.expiresAt : null,
    locked,
    devices: listDevices().map(({ id, name, createdAt, lastSeenAt }) => ({
      id,
      name,
      createdAt,
      lastSeenAt,
      connected: connected.has(id),
    })),
  };
}

export function openPairing(): Promise<MobileStatus> {
  return serial(async () => {
    pairing ??= startPairing(Date.now(), randomInt, carry);
    schedule();
    await syncListener();
    void refreshTailscale();
    changed();
    return mobileStatus();
  });
}

export function closePairing(): Promise<MobileStatus> {
  return serial(async () => {
    pairing = null;
    schedule();
    await syncListener();
    changed();
    return mobileStatus();
  });
}

export function disconnectDevice(id: string): Promise<MobileStatus> {
  return serial(async () => {
    removeDevice(id);
    previewAccess.revokeDevice(id);
    previewServer?.closeDeviceSockets(id);
    bridge.closeDevice(id);
    await syncListener();
    changed();
    return mobileStatus();
  });
}

function checkChannels() {
  const registered = registeredChannels();
  const missing = mobileChannels().filter((channel) => !registered.has(channel));
  if (missing.length === 0) return;
  const message = `Phone methods without a handler: ${missing.join(", ")}`;
  if (is.dev) console.error(`\n${"!".repeat(20)}\n${message}\n${"!".repeat(20)}\n`);
  else console.warn(message);
}

export function initMobile(): void {
  checkChannels();
  initPush({ visibleDeviceIds: () => bridge.visibleDeviceIds(), dnsName: () => tailscale.dnsName });
  void serial(async () => {
    if (listDevices().length === 0) return;
    await syncListener();
    void refreshTailscale();
  });
}

export function closeMobile(): void {
  pairing = null;
  schedule();
  stopRetry();
  void stopListener();
}
