import { describe, expect, it } from "vite-plus/test";
import type { AgentSchedule, ScheduleRule } from "@native/db/types";
import {
  firstRunAt,
  keepsNextRun,
  lastOccurrence,
  nextRun,
  parseTime,
  planDueRuns,
  validRule,
} from "@native/saved-agents/schedule-rule";

const MONDAY = 1;
const WEDNESDAY = 3;
const at = (day: number, hours: number, minutes = 0) => new Date(2026, 11, day, hours, minutes);
const weekly = (weekdays: number[], time = "09:00"): ScheduleRule => ({
  type: "weekly",
  weekdays,
  time,
});

function schedule(id: string, agentId: string, rule: ScheduleRule, due: Date): AgentSchedule {
  return {
    id,
    agentId,
    kind: rule.type === "every" ? "interval" : "schedule",
    rule,
    prompt: "",
    nextRunAt: due.toISOString(),
    lastRunAt: null,
    enabled: true,
  };
}

describe("parseTime", () => {
  it("reads hours and minutes", () => {
    expect(parseTime("9:05")).toEqual({ hours: 9, minutes: 5 });
    expect(parseTime("23:59")).toEqual({ hours: 23, minutes: 59 });
  });

  it("refuses anything else", () => {
    expect(parseTime("24:00")).toBeNull();
    expect(parseTime("9:60")).toBeNull();
    expect(parseTime("nine")).toBeNull();
  });
});

describe("validRule", () => {
  it("needs at least one weekday and a time", () => {
    expect(validRule(weekly([MONDAY]))).toBe(true);
    expect(validRule(weekly([]))).toBe(false);
    expect(validRule(weekly([7]))).toBe(false);
    expect(validRule(weekly([MONDAY], "25:00"))).toBe(false);
  });

  it("needs a whole number of minutes", () => {
    expect(validRule({ type: "every", minutes: 15 })).toBe(true);
    expect(validRule({ type: "every", minutes: 0 })).toBe(false);
    expect(validRule({ type: "every", minutes: 2.5 })).toBe(false);
  });
});

describe("nextRun", () => {
  it("finds the next weekday at that time", () => {
    expect(nextRun(weekly([MONDAY]), at(5, 12))).toEqual(at(7, 9));
    expect(nextRun(weekly([MONDAY]), at(7, 8, 59))).toEqual(at(7, 9));
  });

  it("skips to the next week once the time has passed", () => {
    expect(nextRun(weekly([MONDAY]), at(7, 9))).toEqual(at(14, 9));
  });

  it("picks the closest of several weekdays", () => {
    expect(nextRun(weekly([MONDAY, WEDNESDAY]), at(7, 10))).toEqual(at(9, 9));
  });

  it("adds the interval", () => {
    expect(nextRun({ type: "every", minutes: 15 }, at(7, 10))).toEqual(at(7, 10, 15));
  });

  it("throws on a rule with no time", () => {
    expect(() => nextRun(weekly([]), at(7, 10))).toThrow();
  });
});

describe("lastOccurrence", () => {
  it("returns the due time when nothing was missed", () => {
    expect(lastOccurrence(weekly([MONDAY]), at(7, 9), at(7, 9, 1))).toEqual(at(7, 9));
  });

  it("finds the latest missed weekday", () => {
    expect(lastOccurrence(weekly([MONDAY, WEDNESDAY]), at(7, 9), at(10, 8))).toEqual(at(9, 9));
  });

  it("finds the latest missed interval", () => {
    expect(lastOccurrence({ type: "every", minutes: 15 }, at(7, 10), at(7, 11, 7))).toEqual(
      at(7, 11),
    );
  });
});

describe("firstRunAt", () => {
  it("is empty for a disabled or broken schedule", () => {
    expect(firstRunAt({ rule: weekly([MONDAY]), enabled: false }, at(5, 12))).toBeNull();
    expect(firstRunAt({ rule: weekly([]), enabled: true }, at(5, 12))).toBeNull();
    expect(firstRunAt({ rule: weekly([MONDAY]), enabled: true }, at(5, 12))).toBe(
      at(7, 9).toISOString(),
    );
  });
});

describe("planDueRuns", () => {
  it("runs a schedule that is due now, on time", () => {
    const due = schedule("s1", "a1", weekly([MONDAY]), at(7, 9));
    const plan = planDueRuns([due], at(7, 9, 0));
    expect(plan.runs).toEqual([{ schedule: due, late: false }]);
    expect(plan.advances).toEqual([
      { id: "s1", nextRunAt: at(14, 9).toISOString(), lastRunAt: at(7, 9).toISOString() },
    ]);
  });

  it("marks a run late past two minutes", () => {
    const due = schedule("s1", "a1", { type: "every", minutes: 60 }, at(7, 9));
    expect(planDueRuns([due], at(7, 9, 3)).runs[0]?.late).toBe(true);
  });

  it("runs only the latest missed schedule of each agent", () => {
    const monday = schedule("s1", "a1", weekly([MONDAY]), at(7, 9));
    const often = schedule("s2", "a1", { type: "every", minutes: 30 }, at(7, 9));
    const other = schedule("s3", "a2", weekly([MONDAY]), at(7, 9));
    const now = at(9, 8, 10);
    const plan = planDueRuns([monday, often, other], now);
    expect(plan.runs.map((run) => [run.schedule.id, run.late])).toEqual([
      ["s2", true],
      ["s3", true],
    ]);
    expect(plan.advances.find((item) => item.id === "s1")).toEqual({
      id: "s1",
      nextRunAt: at(14, 9).toISOString(),
    });
    expect(plan.advances.find((item) => item.id === "s2")?.lastRunAt).toBe(now.toISOString());
  });

  it("clears the next run of a broken schedule without running it", () => {
    const broken = schedule("s1", "a1", weekly([]), at(7, 9));
    expect(planDueRuns([broken], at(7, 10))).toEqual({
      runs: [],
      advances: [{ id: "s1", nextRunAt: null }],
    });
  });
});

describe("keepsNextRun", () => {
  const saved = schedule("s1", "a1", weekly([MONDAY]), at(7, 9));

  it("keeps the next run, a missed one too, when the rule and switch stay the same", () => {
    expect(keepsNextRun(saved, { ...saved })).toBe(true);
    expect(keepsNextRun(saved, { ...saved, rule: weekly([MONDAY]) })).toBe(true);
    const twice = { ...saved, rule: weekly([WEDNESDAY, MONDAY]) };
    expect(keepsNextRun(twice, { ...twice, rule: weekly([MONDAY, WEDNESDAY]) })).toBe(true);
  });

  it("recomputes a new, changed or never planned schedule", () => {
    expect(keepsNextRun(undefined, saved)).toBe(false);
    expect(keepsNextRun(saved, { ...saved, rule: weekly([WEDNESDAY]) })).toBe(false);
    expect(keepsNextRun(saved, { ...saved, enabled: false })).toBe(false);
    expect(keepsNextRun(saved, { ...saved, nextRunAt: null })).toBe(false);
  });
});
