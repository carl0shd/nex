import type { Session } from "@native/db/types";

export const isAutomaticRun = (session: Pick<Session, "runTrigger">) =>
  session.runTrigger === "schedule" || session.runTrigger === "interval";
