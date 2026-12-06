import * as sessionRepo from "@native/db/repositories/session.repo";
import {
  agentState,
  onAgentActivity,
  onAgentStopped,
  sendToAgent,
} from "@native/agents/agent-runner";
import { joinMessages } from "@native/saved-agents/relay";

const DELIVER_DELAY_MS = 300;

const held = new Map<string, string[]>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function isOpen(sessionId: string): boolean {
  const session = sessionRepo.getById(sessionId);
  return Boolean(session && !session.archived);
}

function send(sessionId: string, text: string) {
  try {
    sendToAgent(sessionId, text);
  } catch (error) {
    console.warn(`Couldn't send a message to ${sessionId}:`, error);
  }
}

function flush(sessionId: string) {
  timers.delete(sessionId);
  const messages = held.get(sessionId);
  if (!messages?.length || agentState(sessionId) === "running") return;
  held.delete(sessionId);
  if (isOpen(sessionId)) send(sessionId, joinMessages(messages));
}

export function dropInbox(sessionId: string): void {
  held.delete(sessionId);
  clearTimeout(timers.get(sessionId));
  timers.delete(sessionId);
}

export function deliver(sessionId: string, text: string): void {
  if (!isOpen(sessionId)) return;
  if (agentState(sessionId) !== "running" && !held.has(sessionId)) {
    send(sessionId, text);
    return;
  }
  held.set(sessionId, [...(held.get(sessionId) ?? []), text]);
}

export function initInbox(): void {
  onAgentActivity((sessionId, state) => {
    if (state !== "idle" || !held.has(sessionId)) return;
    clearTimeout(timers.get(sessionId));
    timers.set(
      sessionId,
      setTimeout(() => flush(sessionId), DELIVER_DELAY_MS),
    );
  });
  onAgentStopped((sessionId, reason) => {
    if (reason === "closed") dropInbox(sessionId);
  });
}
