import type { Session, Terminal } from "@native/db/types";

export type SessionChange =
  | { type: "upsert"; session: Session; terminals: Terminal[] }
  | { type: "remove"; id: string };
