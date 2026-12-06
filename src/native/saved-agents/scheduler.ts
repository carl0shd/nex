import { powerMonitor } from "electron";
import * as agentScheduleRepo from "@native/db/repositories/agent-schedule.repo";
import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import type { AgentSchedule, Session } from "@native/db/types";
import {
  agentState,
  onAgentStopped,
  onAgentTurnEnd,
  stopAgent,
  type AgentTurnEnd,
} from "@native/agents/agent-runner";
import { publishSession } from "@native/chats/session-events";
import { publishSchedules } from "@native/saved-agents/events";
import {
  awaitsUser,
  isAutomaticRun,
  seesRun,
  type RunSeenBy,
} from "@native/saved-agents/quiet-runs";
import {
  firstRunAt,
  keepsNextRun,
  planDueRuns,
  type ScheduleAdvance,
} from "@native/saved-agents/schedule-rule";
import { runSavedAgent } from "@native/saved-agents/run";

const TICK_MS = 30_000;
const FIRST_TICK_MS = 5_000;
const STOP_JUDGED_RUN_MS = 1_000;
const DEFAULT_CHECK = "Run your check.";

let ticking = false;
const judged = new Set<string>();

function canRun(agentId: string): boolean {
  const agent = savedAgentRepo.getById(agentId);
  const workspace = agent ? workspaceRepo.getById(agent.workspaceId) : null;
  return Boolean(agent && workspace && !workspace.archived);
}

function stillChecking(schedule: AgentSchedule): boolean {
  return sessionRepo
    .getBySavedAgent(schedule.agentId)
    .some(
      (session) =>
        !session.archived &&
        isAutomaticRun(session) &&
        (agentState(session.id) === "running" ||
          (schedule.kind === "interval" && awaitsUser(session))),
    );
}

function startRun(schedule: AgentSchedule, late: boolean): Promise<Session> {
  return runSavedAgent({
    agentId: schedule.agentId,
    message: schedule.prompt.trim() || DEFAULT_CHECK,
    trigger: schedule.kind,
    late,
  });
}

function recordRun(advance: ScheduleAdvance, at: Date) {
  agentScheduleRepo.setRun(advance.id, {
    lastRunAt: at.toISOString(),
    nextRunAt: advance.nextRunAt,
  });
  publishSchedules();
}

async function tick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const now = new Date();
    const due = agentScheduleRepo.getDue(now.toISOString());
    if (due.length > 0) {
      const { runs, advances } = planDueRuns(due, now);
      for (const advance of advances) {
        agentScheduleRepo.setRun(advance.id, { nextRunAt: advance.nextRunAt });
      }
      publishSchedules();
      for (const run of runs) {
        const { schedule } = run;
        if (!canRun(schedule.agentId) || stillChecking(schedule)) continue;
        const advance = advances.find((item) => item.id === schedule.id);
        await startRun(schedule, run.late)
          .then(() => advance && recordRun(advance, now))
          .catch((error: unknown) =>
            console.warn(`Couldn't start the scheduled run of ${schedule.agentId}:`, error),
          );
      }
    }
  } finally {
    ticking = false;
  }
}

function judgeFirstTurn(sessionId: string, turn: AgentTurnEnd) {
  if (judged.has(sessionId)) return;
  const session = sessionRepo.getById(sessionId);
  if (!session || !isAutomaticRun(session) || session.runSeen) return;
  judged.add(sessionId);
  if (session.runResult === null) {
    sessionRepo.update(sessionId, { runResult: turn.isError ? "attention" : "quiet" });
    publishSession(sessionId);
  }
  setTimeout(() => {
    if (agentState(sessionId) === "idle") stopAgent(sessionId);
  }, STOP_JUDGED_RUN_MS);
}

export function seeRun(sessionId: string, by: RunSeenBy): void {
  const session = sessionRepo.getById(sessionId);
  if (!session || !seesRun(session, by)) return;
  sessionRepo.update(sessionId, { runSeen: true });
  publishSession(sessionId);
}

export function rescheduleAgent(agentId: string, before: readonly AgentSchedule[] = []): void {
  const now = new Date();
  for (const schedule of agentScheduleRepo.getByAgent(agentId)) {
    const saved = before.find((item) => item.id === schedule.id);
    if (keepsNextRun(saved, schedule)) continue;
    agentScheduleRepo.setRun(schedule.id, { nextRunAt: firstRunAt(schedule, now) });
  }
  publishSchedules();
}

export async function runScheduleNow(scheduleId: string): Promise<Session | null> {
  const schedule = agentScheduleRepo.getAll().find((item) => item.id === scheduleId);
  if (!schedule || !canRun(schedule.agentId)) return null;
  const now = new Date();
  const session = await startRun(schedule, false);
  recordRun({ id: schedule.id, nextRunAt: schedule.nextRunAt }, now);
  return session;
}

export function initScheduler(): void {
  const now = new Date();
  for (const schedule of agentScheduleRepo.getAll()) {
    if (schedule.enabled && !schedule.nextRunAt) {
      agentScheduleRepo.setRun(schedule.id, { nextRunAt: firstRunAt(schedule, now) });
    }
  }
  onAgentTurnEnd(judgeFirstTurn);
  onAgentStopped((sessionId, reason) => {
    if (reason === "closed") judged.delete(sessionId);
  });
  powerMonitor.on("resume", () => void tick());
  setTimeout(() => void tick(), FIRST_TICK_MS);
  setInterval(() => void tick(), TICK_MS);
}
