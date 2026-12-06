import type { Session } from "@native/db/types";

export function rescheduleAgent(_agentId: string): void {}

export async function runScheduleNow(_scheduleId: string): Promise<Session | null> {
  return null;
}
