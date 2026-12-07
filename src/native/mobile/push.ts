import { generateVAPIDKeys, sendNotification, WebPushError } from "web-push";
import {
  onAgentActivity,
  onAgentStopped,
  onAgentTurnEnd,
  type AgentTurnEnd,
} from "@native/agents/agent-runner";
import {
  onPermissionRequest,
  pendingPermissions,
  type PermissionRequest,
} from "@native/agents/permissions";
import type { SessionChange } from "@native/chats/types";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as settingsRepo from "@native/db/repositories/settings.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import type { Session } from "@native/db/types";
import { addBroadcastSink } from "@native/ipc/broadcast";
import { IPC } from "@native/ipc/channels";
import { awaitsUser, isAutomaticRun } from "@native/saved-agents/quiet-runs";
import { dropDevicePush, listDevices, setDevicePush } from "./devices";
import type { MobileDevice, MobilePush } from "./devices-model";
import {
  hiddenProjectIds,
  newAttentionRuns,
  newlyNeedingYou,
  pushKindFor,
  pushPayload,
  shouldPush,
  type PushPayload,
  type RunSession,
} from "./push-plan";

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

export interface PushDeps {
  visibleDeviceIds(): ReadonlySet<string>;
  dnsName(): string | null;
}

type Urgency = "normal" | "high";

const VAPID_SETTING = "mobile-vapid";
// Unverified with Apple. On a refusal Nex signs with the tailnet address instead,
// which then reaches Apple's and Google's push services.
const VAPID_SUBJECT = "mailto:push@nex.invalid";
const APPLE_PUSH = /(^|\.)push\.apple\.com$/;
const SEND_TIMEOUT_MS = 10_000;
const TTL_S = 12 * 60 * 60;
const INTERRUPT_WINDOW_MS = 15_000;

let started = false;
let siteSubject = false;

function isVapid(value: unknown): value is VapidKeys {
  if (typeof value !== "object" || value === null) return false;
  const { publicKey, privateKey } = value as Record<string, unknown>;
  return typeof publicKey === "string" && typeof privateKey === "string";
}

export function vapidKeys(): VapidKeys {
  const stored = settingsRepo.get<unknown>(VAPID_SETTING, null);
  if (isVapid(stored)) return stored;
  const { publicKey, privateKey } = generateVAPIDKeys();
  settingsRepo.set(VAPID_SETTING, { publicKey, privateKey });
  return { publicKey, privateKey };
}

export const pushPublicKey = () => vapidKeys().publicKey;

export const subscribePush = (deviceId: string, push: MobilePush) => setDevicePush(deviceId, push);

export const unsubscribePush = (deviceId: string) => setDevicePush(deviceId, null);

const isApple = (endpoint: string) => {
  try {
    return APPLE_PUSH.test(new URL(endpoint).hostname);
  } catch {
    return false;
  }
};

const badJwt = (error: WebPushError) => error.statusCode === 403 && /BadJwtToken/i.test(error.body);

async function deliver(push: MobilePush, payload: PushPayload, urgency: Urgency, subject: string) {
  await sendNotification(push, JSON.stringify(payload), {
    vapidDetails: { subject, ...vapidKeys() },
    TTL: TTL_S,
    urgency,
    timeout: SEND_TIMEOUT_MS,
  });
}

async function send(device: MobileDevice, payload: PushPayload, urgency: Urgency, deps: PushDeps) {
  const push = device.push;
  if (!push) return;
  const dnsName = deps.dnsName();
  const fallback = dnsName ? `https://${dnsName}` : null;
  const subject = siteSubject && fallback ? fallback : VAPID_SUBJECT;
  try {
    await deliver(push, payload, urgency, subject);
  } catch (error) {
    if (!(error instanceof WebPushError)) {
      console.warn("Couldn't notify the phone:", error);
      return;
    }
    if (error.statusCode === 404 || error.statusCode === 410) {
      dropDevicePush(device.id, push.endpoint);
      return;
    }
    if (badJwt(error) && isApple(push.endpoint) && fallback && subject !== fallback) {
      console.warn(`Apple refused the push sender ${VAPID_SUBJECT}; using ${fallback} instead`);
      siteSubject = true;
      await deliver(push, payload, urgency, fallback).catch((retry: unknown) =>
        console.warn("Couldn't notify the phone:", retry),
      );
      return;
    }
    console.warn(`Couldn't notify the phone (${error.statusCode}):`, error.body);
  }
}

function pushAll(payload: PushPayload, urgency: Urgency, deps: PushDeps) {
  const visibleDeviceIds = deps.visibleDeviceIds();
  for (const device of listDevices()) {
    if (!shouldPush(device, { visibleDeviceIds })) continue;
    send(device, payload, urgency, deps).catch((error: unknown) =>
      console.warn("Couldn't notify the phone:", error),
    );
  }
}

const hiddenProjects = () =>
  hiddenProjectIds(projectRepo.getAll(), workspaceRepo.getAllWithPersonal());

function shownSession(sessionId: string): Session | null {
  const session = sessionRepo.getById(sessionId);
  if (!session || session.archived || hiddenProjects().has(session.projectId)) return null;
  return session;
}

function permissionAsked(request: PermissionRequest, deps: PushDeps) {
  const others = pendingPermissions().filter((item) => item.id !== request.id);
  const before = new Set(others.map((item) => item.sessionId));
  const after = new Set([...before, request.sessionId]);
  if (newlyNeedingYou(before, after).size === 0) return;
  const session = shownSession(request.sessionId);
  if (!session) return;
  const payload = pushPayload(pushKindFor(request.tool), session, { tool: request.tool });
  pushAll(payload, "high", deps);
}

function watchTurns(deps: PushDeps) {
  const working = new Set<string>();
  const interrupted = new Map<string, number>();
  onAgentActivity((sessionId, state) => {
    if (state === "running") working.add(sessionId);
  });
  onAgentStopped((sessionId, reason) => {
    if (reason === "closed") {
      working.delete(sessionId);
      interrupted.delete(sessionId);
    } else if (working.has(sessionId)) {
      interrupted.set(sessionId, Date.now());
    }
  });
  onAgentTurnEnd((sessionId, turn: AgentTurnEnd) => {
    working.delete(sessionId);
    const stoppedAt = interrupted.get(sessionId);
    interrupted.delete(sessionId);
    if (stoppedAt !== undefined && Date.now() - stoppedAt < INTERRUPT_WINDOW_MS) return;
    if (turn.isError) return;
    if (pendingPermissions().some((request) => request.sessionId === sessionId)) return;
    const session = shownSession(sessionId);
    if (!session || isAutomaticRun(session) || session.parentId) return;
    pushAll(pushPayload("done", session), "normal", deps);
  });
}

function watchRuns(deps: PushDeps) {
  const runs = new Map<string, RunSession>(
    [...sessionRepo.getAll(), ...sessionRepo.getArchived()].map((session) => [session.id, session]),
  );
  addBroadcastSink((channel, payload) => {
    if (channel !== IPC.SESSION_CHANGED) return;
    const change = payload as SessionChange;
    if (change.type === "remove") {
      runs.delete(change.id);
      return;
    }
    const prev = runs.get(change.session.id);
    runs.set(change.session.id, change.session);
    if (!awaitsUser(change.session)) return;
    const fresh = newAttentionRuns(prev ? [prev] : [], [change.session], hiddenProjects());
    for (const session of fresh) {
      const agent = session.savedAgentId ? savedAgentRepo.getById(session.savedAgentId) : null;
      pushAll(pushPayload("attention", session, { agentName: agent?.name }), "normal", deps);
    }
  });
}

export function initPush(deps: PushDeps): void {
  if (started) return;
  started = true;
  onPermissionRequest((request) => permissionAsked(request, deps));
  watchTurns(deps);
  watchRuns(deps);
}
