import type { AgentSchedule, ScheduleRule } from "@native/db/types";

export const LATE_AFTER_MS = 2 * 60_000;
export const MIN_INTERVAL_MINUTES = 1;
export const MAX_INTERVAL_MINUTES = 7 * 24 * 60;

const MINUTE_MS = 60_000;
const WEEK_DAYS = 7;

export function parseTime(time: string): { hours: number; minutes: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours <= 23 && minutes <= 59 ? { hours, minutes } : null;
}

export function validRule(rule: ScheduleRule): boolean {
  if (rule.type === "every") {
    return (
      Number.isInteger(rule.minutes) &&
      rule.minutes >= MIN_INTERVAL_MINUTES &&
      rule.minutes <= MAX_INTERVAL_MINUTES
    );
  }
  return (
    rule.weekdays.length > 0 &&
    rule.weekdays.every((day) => Number.isInteger(day) && day >= 0 && day < WEEK_DAYS) &&
    parseTime(rule.time) !== null
  );
}

const atTime = (day: Date, offset: number, time: { hours: number; minutes: number }) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, time.hours, time.minutes);

export function nextRun(rule: ScheduleRule, after: Date): Date {
  if (!validRule(rule)) throw new Error("This schedule has no valid time");
  if (rule.type === "every") return new Date(after.getTime() + rule.minutes * MINUTE_MS);
  const time = parseTime(rule.time);
  if (!time) throw new Error("This schedule has no valid time");
  for (let offset = 0; offset <= WEEK_DAYS; offset++) {
    const candidate = atTime(after, offset, time);
    if (candidate > after && rule.weekdays.includes(candidate.getDay())) return candidate;
  }
  throw new Error("This schedule has no valid time");
}

export function lastOccurrence(rule: ScheduleRule, due: Date, now: Date): Date {
  if (now <= due || !validRule(rule)) return due;
  if (rule.type === "every") {
    const step = rule.minutes * MINUTE_MS;
    return new Date(due.getTime() + Math.floor((now.getTime() - due.getTime()) / step) * step);
  }
  const time = parseTime(rule.time);
  if (!time) return due;
  for (let offset = 0; offset <= WEEK_DAYS; offset++) {
    const candidate = atTime(now, -offset, time);
    if (candidate < due) break;
    if (candidate <= now && rule.weekdays.includes(candidate.getDay())) return candidate;
  }
  return due;
}

export function firstRunAt(schedule: Pick<AgentSchedule, "rule" | "enabled">, now: Date) {
  return schedule.enabled && validRule(schedule.rule)
    ? nextRun(schedule.rule, now).toISOString()
    : null;
}

export interface DueRun {
  schedule: AgentSchedule;
  late: boolean;
}

export interface ScheduleAdvance {
  id: string;
  nextRunAt: string | null;
  lastRunAt?: string;
}

export function planDueRuns(
  due: readonly AgentSchedule[],
  now: Date,
): { runs: DueRun[]; advances: ScheduleAdvance[] } {
  const latest = new Map<string, { schedule: AgentSchedule; at: Date }>();
  const advances: ScheduleAdvance[] = [];
  for (const schedule of due) {
    if (!schedule.nextRunAt || !schedule.enabled) continue;
    if (!validRule(schedule.rule)) {
      advances.push({ id: schedule.id, nextRunAt: null });
      continue;
    }
    const at = lastOccurrence(schedule.rule, new Date(schedule.nextRunAt), now);
    advances.push({ id: schedule.id, nextRunAt: nextRun(schedule.rule, now).toISOString() });
    const current = latest.get(schedule.agentId);
    if (!current || at > current.at) latest.set(schedule.agentId, { schedule, at });
  }
  const runs = [...latest.values()].map(({ schedule, at }) => ({
    schedule,
    late: now.getTime() - at.getTime() > LATE_AFTER_MS,
  }));
  const ran = new Set(runs.map((run) => run.schedule.id));
  return {
    runs,
    advances: advances.map((advance) =>
      ran.has(advance.id) ? { ...advance, lastRunAt: now.toISOString() } : advance,
    ),
  };
}

function sameRule(a: ScheduleRule, b: ScheduleRule): boolean {
  if (a.type === "every") return b.type === "every" && a.minutes === b.minutes;
  if (b.type === "every") return false;
  const days = (rule: { weekdays: number[] }) => [...rule.weekdays].sort().join(",");
  return a.time === b.time && days(a) === days(b);
}

export function keepsNextRun(
  before: Pick<AgentSchedule, "rule" | "enabled"> | undefined,
  after: Pick<AgentSchedule, "rule" | "enabled" | "nextRunAt">,
): boolean {
  return Boolean(
    before &&
    after.nextRunAt &&
    before.enabled === after.enabled &&
    sameRule(before.rule, after.rule),
  );
}
