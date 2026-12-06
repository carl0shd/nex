import type { Session } from "@native/db/types";

export const QUIET_RUNS_KEPT_MS = 24 * 60 * 60_000;

export const isAutomaticRun = (session: Pick<Session, "runTrigger">) =>
  session.runTrigger === "schedule" || session.runTrigger === "interval";

export function storedTime(value: string): number {
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(" ", "T")}Z`
    : value;
  return Date.parse(iso);
}

export function staleQuietRuns(
  sessions: readonly Pick<Session, "id" | "kind" | "runTrigger" | "runResult" | "createdAt">[],
  now: Date,
): string[] {
  return sessions
    .filter(
      (session) =>
        session.kind === "chat" &&
        isAutomaticRun(session) &&
        session.runResult === "quiet" &&
        now.getTime() - storedTime(session.createdAt) > QUIET_RUNS_KEPT_MS,
    )
    .map((session) => session.id);
}
