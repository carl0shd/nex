import type { UsageSummary } from "@native/usage/types";
import { activeLimit, comparedToAverage, formatUsd, sessionForecast } from "@/lib/usage";

type StatusCounts = { working: number; waiting: number; idle: number };

export interface HomeStatsData {
  conversations: StatusCounts;
  branches?: StatusCounts;
  agents?: { count: number; next: string | null };
  spend?: { today: string; compared: string };
  limit?: { label: string; percent: number; resetsIn: string };
  environments?: { running: number; usedGb: number; totalGb: number };
}

export function usageStats(
  summary: UsageSummary | null,
  now: Date,
): Pick<HomeStatsData, "spend" | "limit"> {
  if (!summary) return {};
  const account = summary.accounts.find((item) => item.isDefault) ?? summary.accounts[0];
  const spend = {
    today: formatUsd(summary.today.inNex.costUsd),
    compared: comparedToAverage(summary.trend.map((day) => day.inNexCostUsd)),
  };
  if (!account) return { spend };
  const { window, percent, resetsAt } = activeLimit(account);
  const forecast = sessionForecast(percent, resetsAt, now, window);
  return {
    spend,
    limit: {
      label: window === "session" ? "Session limit" : "Weekly limit",
      percent: forecast.percent,
      resetsIn: forecast.resetsIn === "—" ? "No session running" : `Resets in ${forecast.resetsIn}`,
    },
  };
}
