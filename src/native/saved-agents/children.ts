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
import { deliver, dropInbox } from "@native/saved-agents/inbox";
import { finishedMessage } from "@native/saved-agents/relay";

export interface ChildAnswer extends AgentTurnEnd {
  at: string;
}

const answers = new Map<string, ChildAnswer>();
const INTERRUPTED_TURN_MS = 5000;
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
  dropInbox(parentId);
  for (const child of runningChildren(parentId)) {
    stoppedByParent.set(child.id, Date.now() + INTERRUPTED_TURN_MS);
    interruptAgent(child.id);
  }
}

export function initChildren(): void {
  onAgentTurnEnd(relayTurn);
  onAgentStopped((sessionId) => stopChildren(sessionId));
}
