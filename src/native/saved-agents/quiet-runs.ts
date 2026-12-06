import type { Session } from "@native/db/types";

export const isAutomaticRun = (session: Pick<Session, "runTrigger">) =>
  session.runTrigger === "schedule" || session.runTrigger === "interval";

type RunFields = Pick<Session, "runTrigger" | "runResult" | "runSeen" | "archived">;

export const awaitsUser = (session: RunFields) =>
  isAutomaticRun(session) &&
  session.runResult === "attention" &&
  !session.runSeen &&
  !session.archived;

export type RunSeenBy = "opened" | "answered";

export function seesRun(session: RunFields, by: RunSeenBy): boolean {
  if (!isAutomaticRun(session) || session.runSeen) return false;
  return by === "answered" || session.runResult === "attention";
}
