import { describe, expect, it } from "vite-plus/test";
import { averageContext, spendParts, weeklyLimits } from "./usage";

const account = {
  fiveHourPercent: 35,
  fiveHourResetsAt: "2026-12-14T20:10:00Z",
  sevenDayPercent: 5,
  sevenDayResetsAt: "2026-12-19T03:00:00Z",
};

describe("weeklyLimits", () => {
  it("lists the week and each model's own week from the limits", () => {
    const rows = weeklyLimits(
      {
        ...account,
        limits: [
          { kind: "session", label: "Session · 5h", percent: 35, resetsAt: null },
          { kind: "weekly_all", label: "Weekly", percent: 5, resetsAt: null },
          { kind: "weekly_scoped", label: "Weekly · Fable", percent: 1.4, resetsAt: null },
        ],
      },
      "session",
    );
    expect(rows.map((row) => [row.label, row.percent])).toEqual([
      ["This week", 5],
      ["This week · Fable", 1],
    ]);
  });

  it("falls back to the seven-day window when the limits list is empty", () => {
    const rows = weeklyLimits({ ...account, limits: [] }, "session");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ label: "This week", percent: 5 });
    expect(rows[0]?.resets).toMatch(/^Resets /);
  });

  it("leaves the week out when it is already the main gauge", () => {
    expect(weeklyLimits({ ...account, fiveHourPercent: null, limits: [] }, "weekly")).toEqual([]);
  });
});

const totals = {
  costUsd: 1,
  requests: 4,
  parts: { input: 0.01, output: 0.2, cacheWrite: 0.3, cacheRead: 0.49 },
  tokens: { input: 400, output: 8_000, cacheWrite5m: 0, cacheWrite1h: 40_000, cacheRead: 759_600 },
};

describe("spendParts", () => {
  it("names where the money went, rereading first", () => {
    expect(spendParts(totals).map((part) => [part.id, part.costUsd, part.tokens])).toEqual([
      ["reread", 0.49, 759_600],
      ["cached", 0.3, 40_000],
      ["replies", 0.2, 8_000],
      ["input", 0.01, 400],
    ]);
  });
});

describe("averageContext", () => {
  it("averages what each request sent, not what it wrote back", () => {
    expect(averageContext(totals)).toBe(200_000);
  });

  it("is zero with no requests", () => {
    expect(averageContext({ ...totals, requests: 0 })).toBe(0);
  });
});
