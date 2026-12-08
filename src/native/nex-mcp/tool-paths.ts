import { isAbsolute, relative, resolve, sep } from "path";
import type { SessionKind } from "@native/db/types";
import type { NexView } from "@native/nex-mcp/types";

const TASK_VIEWS: readonly NexView[] = ["agent", "changes", "browser", "shell", "notes"];
const CHAT_VIEWS: readonly NexView[] = ["agent", "files", "browser", "shell", "notes"];
const BRANCHED_VIEWS: readonly NexView[] = [
  "agent",
  "changes",
  "files",
  "browser",
  "shell",
  "notes",
];

export function viewsFor(kind: SessionKind, wasConversation = false): readonly NexView[] {
  if (kind === "chat") return CHAT_VIEWS;
  return wasConversation ? BRANCHED_VIEWS : TASK_VIEWS;
}

export const VIEW_NAMES: Record<NexView, string> = {
  agent: "the conversation",
  changes: "Changes",
  files: "Files",
  browser: "Browser",
  shell: "Shell",
  notes: "Notes",
};

export function pathInside(root: string, path: string): string | null {
  const rel = relative(root, resolve(root, path));
  if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
  return rel.split(sep).join("/");
}

export function patchTouches(patch: string, path: string): boolean {
  return patch
    .split("\n")
    .some((line) =>
      line.startsWith("diff --git ")
        ? line.startsWith(`diff --git a/${path} `) || line.endsWith(` b/${path}`)
        : line === `+++ b/${path}` || line === `--- a/${path}`,
    );
}
