import { randomUUID } from "crypto";
import { getDb } from "@native/db/database";
import type { AgentSchedule, AgentScheduleInput, ScheduleRule } from "@native/db/types";

interface AgentScheduleRow {
  id: string;
  agent_id: string;
  kind: string;
  rule: string;
  prompt: string;
  next_run_at: string | null;
  last_run_at: string | null;
  enabled: number;
  created_at: string;
}

function toSchedule(row: AgentScheduleRow): AgentSchedule {
  return {
    id: row.id,
    agentId: row.agent_id,
    kind: row.kind as AgentSchedule["kind"],
    rule: JSON.parse(row.rule) as ScheduleRule,
    prompt: row.prompt,
    nextRunAt: row.next_run_at,
    lastRunAt: row.last_run_at,
    enabled: row.enabled === 1,
  };
}

export function getAll(): AgentSchedule[] {
  const rows = getDb()
    .prepare("SELECT * FROM agent_schedules ORDER BY created_at")
    .all() as AgentScheduleRow[];
  return rows.map(toSchedule);
}

export function getByAgent(agentId: string): AgentSchedule[] {
  const rows = getDb()
    .prepare("SELECT * FROM agent_schedules WHERE agent_id = ? ORDER BY created_at")
    .all(agentId) as AgentScheduleRow[];
  return rows.map(toSchedule);
}

export function replaceForAgent(agentId: string, inputs: AgentScheduleInput[]): AgentSchedule[] {
  const db = getDb();
  const kept = new Set(inputs.flatMap((input) => (input.id ? [input.id] : [])));
  const change = db.prepare(
    "UPDATE agent_schedules SET kind = ?, rule = ?, prompt = ?, enabled = ? WHERE id = ? AND agent_id = ?",
  );
  const insert = db.prepare(
    "INSERT INTO agent_schedules (id, agent_id, kind, rule, prompt, enabled) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const drop = db.prepare("DELETE FROM agent_schedules WHERE id = ?");
  db.transaction(() => {
    for (const existing of getByAgent(agentId)) {
      if (!kept.has(existing.id)) drop.run(existing.id);
    }
    for (const input of inputs) {
      const values = [input.kind, JSON.stringify(input.rule), input.prompt, input.enabled ? 1 : 0];
      const changed = input.id ? change.run(...values, input.id, agentId).changes : 0;
      if (changed === 0) insert.run(randomUUID(), agentId, ...values);
    }
  })();
  return getByAgent(agentId);
}

export function setRun(id: string, run: { lastRunAt?: string; nextRunAt: string | null }): void {
  const db = getDb();
  if (run.lastRunAt === undefined) {
    db.prepare("UPDATE agent_schedules SET next_run_at = ? WHERE id = ?").run(run.nextRunAt, id);
    return;
  }
  db.prepare("UPDATE agent_schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?").run(
    run.lastRunAt,
    run.nextRunAt,
    id,
  );
}

export function getDue(nowIso: string): AgentSchedule[] {
  const rows = getDb()
    .prepare(
      "SELECT * FROM agent_schedules WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at",
    )
    .all(nowIso) as AgentScheduleRow[];
  return rows.map(toSchedule);
}
