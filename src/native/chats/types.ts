import type { Session, Terminal } from "@native/db/types";

export type SessionChange =
  | { type: "upsert"; session: Session; terminals: Terminal[] }
  | { type: "remove"; id: string };

export interface SessionFile {
  path: string;
  size: number;
  modifiedAt: number;
  writing: boolean;
}

export type SessionFilePreview =
  | { kind: "text"; text: string; truncated: boolean }
  | { kind: "image"; url: string }
  | { kind: "binary" };
