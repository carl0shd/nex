import { powerMonitor } from "electron";
import * as agentScheduleRepo from "@native/db/repositories/agent-schedule.repo";
import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import type { AgentSchedule, Session } from "@native/db/types";
import {
  agentState,
  onAgentTurnEnd,
  stopAgent,
  type AgentTurnEnd,
} from "@native/agents/agent-runner";
import { pendingPermissions } from "@native/agents/permissions";
import { archiveChat } from "@native/chats/close";
import { publishSession } from "@native/chats/session-events";
import { publishSchedules } from "@native/saved-agents/events";
import { isAutomaticRun, staleQuietRuns } from "@native/saved-agents/quiet-runs";
import { firstRunAt, planDueRuns } from "@native/saved-agents/schedule-rule";
import { runSavedAgent } from "@native/saved-agents/run";

const TICK_MS = 30_000;
const FIRST_TICK_MS = 5_000;
const STOP_QUIET_RUN_MS = 1_000;
const DEFAULT_CHECK = "Run your check.";

let ticking = false;
const judged = new Set<string>();

function canRun(agentId: string): boolean {
  const agent = savedAgentRepo.getById(agentId);
  const workspace = agent ? workspaceRepo.getById(agent.workspaceId) : null;
  return Boolean(agent && workspace && !workspace.archived);
}

const stillChecking = (agentId: string) =>
  sessionRepo
    .getBySavedAgent(agentId)
    .some(
      (session) =>
        !session.archived && isAutomaticRun(session) && agentState(session.id) === "running",
    );

function startRun(schedule: AgentSchedule, late: boolean): Promise<Session> {
  return runSavedAgent({
    agentId: schedule.agentId,
    message: schedule.prompt.trim() || DEFAULT_CHECK,
    trigger: schedule.kind,
    late,
  });
}

async function tick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const now = new Date();
    const due = agentScheduleRepo.getDue(now.toISOString());
    if (due.length > 0) {
      const { runs, advances } = planDueRuns(due, now);
      for (const advance of advances) agentScheduleRepo.setRun(advance.id, advance);
      publishSchedules();
      for (const run of runs) {
        if (!canRun(run.schedule.agentId) || stillChecking(run.schedule.agentId)) continue;
        await startRun(run.schedule, run.late).catch((error: unknown) =>
          console.warn(`Couldn't start the scheduled run of ${run.schedule.agentId}:`, error),
        );
      }
    }
    archiveQuietRuns(now);
  } finally {
    ticking = false;
  }
}

function archiveQuietRuns(now: Date) {
  for (const id of staleQuietRuns(sessionRepo.getAll(), now)) {
    if (agentState(id) === "running") continue;
    void archiveChat(id).catch((error: unknown) =>
      console.warn(`Couldn't archive the quiet run ${id}:`, error),
    );
  }
}

function judgeFirstTurn(sessionId: string, turn: AgentTurnEnd) {
  if (judged.has(sessionId)) return;
  const session = sessionRepo.getById(sessionId);
  if (!session || !isAutomaticRun(session) || session.runResult !== null) return;
  judged.add(sessionId);
  const asking = pendingPermissions().some((request) => request.sessionId === sessionId);
  const result = turn.isError || asking ? "attention" : "quiet";
  sessionRepo.update(sessionId, { runResult: result });
  publishSession(sessionId);
  if (result !== "quiet") return;
  setTimeout(() => {
    if (agentState(sessionId) === "idle") stopAgent(sessionId);
  }, STOP_QUIET_RUN_MS);
}

export function rescheduleAgent(agentId: string): void {
  const now = new Date();
  for (const schedule of agentScheduleRepo.getByAgent(agentId)) {
    agentScheduleRepo.setRun(schedule.id, { nextRunAt: firstRunAt(schedule, now) });
  }
  publishSchedules();
}

export async function runScheduleNow(scheduleId: string): Promise<Session | null> {
  const schedule = agentScheduleRepo.getAll().find((item) => item.id === scheduleId);
  if (!schedule || !canRun(schedule.agentId)) return null;
  agentScheduleRepo.setRun(schedule.id, {
    lastRunAt: new Date().toISOString(),
    nextRunAt: schedule.nextRunAt,
  });
  publishSchedules();
  return startRun(schedule, false);
}

export function initScheduler(): void {
  const now = new Date();
  for (const schedule of agentScheduleRepo.getAll()) {
    if (schedule.enabled && !schedule.nextRunAt) {
      agentScheduleRepo.setRun(schedule.id, { nextRunAt: firstRunAt(schedule, now) });
    }
  }
  onAgentTurnEnd(judgeFirstTurn);
  powerMonitor.on("resume", () => void tick());
  setTimeout(() => void tick(), FIRST_TICK_MS);
  setInterval(() => void tick(), TICK_MS);
}
