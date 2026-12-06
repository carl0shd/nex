import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import type { Session } from "@native/db/types";
import {
  agentState,
  interruptAgent,
  onAgentStopped,
  onAgentTurnEnd,
  type AgentTurnEnd,
} from "@native/agents/agent-runner";
import { deliver } from "@native/saved-agents/inbox";
import { finishedMessage, sqliteTimeMs } from "@native/saved-agents/relay";

export interface ChildAnswer extends AgentTurnEnd {
  at: string;
}

const answers = new Map<string, ChildAnswer>();
const INTERRUPTED_TURN_MS = 5000;
const FIRST_TURN_WINDOW_MS = 10 * 60_000;
const stoppedByParent = new Map<string, number>();

export function childAnswer(sessionId: string): ChildAnswer | null {
  return answers.get(sessionId) ?? null;
}

export function agentNameOf(session: Session): string {
  const agent = session.savedAgentId ? savedAgentRepo.getById(session.savedAgentId) : null;
  return agent?.name ?? (session.title || "The agent");
}

export function runningChildren(parentId: string): Session[] {
  return sessionRepo.getChildren(parentId).filter((child) => agentState(child.id) === "running");
}

const launching = new Map<string, number>();

function busy(child: Session, now: number): boolean {
  if (agentState(child.id) === "running") return true;
  return !answers.has(child.id) && now - sqliteTimeMs(child.createdAt) < FIRST_TURN_WINDOW_MS;
}

export function workingChildren(parentId: string): number {
  const now = Date.now();
  const children = sessionRepo.getChildren(parentId).filter((child) => busy(child, now));
  return children.length + (launching.get(parentId) ?? 0);
}

export async function launchChild<T>(parentId: string, launch: () => Promise<T>): Promise<T> {
  launching.set(parentId, (launching.get(parentId) ?? 0) + 1);
  try {
    return await launch();
  } finally {
    const left = (launching.get(parentId) ?? 1) - 1;
    if (left > 0) launching.set(parentId, left);
    else launching.delete(parentId);
  }
}

function relayTurn(sessionId: string, turn: AgentTurnEnd) {
  const session = sessionRepo.getById(sessionId);
  if (!session?.parentId) return;
  answers.set(sessionId, { ...turn, at: new Date().toISOString() });
  const stoppedUntil = stoppedByParent.get(sessionId);
  stoppedByParent.delete(sessionId);
  if (stoppedUntil !== undefined && stoppedUntil > Date.now()) return;
  deliver(session.parentId, finishedMessage(agentNameOf(session), turn));
}

function stopChildren(parentId: string) {
  for (const child of runningChildren(parentId)) {
    stoppedByParent.set(child.id, Date.now() + INTERRUPTED_TURN_MS);
    interruptAgent(child.id, "stop");
  }
}

export function initChildren(): void {
  onAgentTurnEnd(relayTurn);
  onAgentStopped((sessionId, reason) => {
    if (reason === "interrupt") return;
    stopChildren(sessionId);
    if (reason === "closed") {
      answers.delete(sessionId);
      stoppedByParent.delete(sessionId);
    }
  });
}
