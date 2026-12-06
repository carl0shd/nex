import { join } from "path";
import type { SessionKind } from "@native/db/types";

export const POINTER_FILE = "kioku.yaml";
export const NEX_POINTER_HEADER =
  "# Nex keeps this file: it points the conversations here at their memories.";

export interface PointerNames {
  project: string | null;
  workspace: string | null;
}

export type PointerOwner = "nex" | "user";

export interface PointerFile {
  path: string;
  owner: PointerOwner;
  content: string | null;
  expected: string | null;
}

export function nexPointerText(names: PointerNames): string | null {
  const lines = [
    names.project && `brain: ${names.project}`,
    names.workspace && `team: ${names.workspace}`,
  ].filter(Boolean);
  return lines.length > 0 ? [NEX_POINTER_HEADER, ...lines, ""].join("\n") : null;
}

export const userPointerText = (project: string) => `brain: ${project}\n`;

export function chatPointer(chatsDir: string, scopeId: string, names: PointerNames): PointerFile {
  return {
    path: join(chatsDir, scopeId, POINTER_FILE),
    owner: "nex",
    content: nexPointerText(names),
    expected: null,
  };
}

export function worktreesPointer(projectPath: string, names: PointerNames): PointerFile {
  return {
    path: join(projectPath, ".worktrees", POINTER_FILE),
    owner: "nex",
    content: nexPointerText(names),
    expected: null,
  };
}

export function folderPointer(projectPath: string, projectBrain: string, on: boolean): PointerFile {
  const text = userPointerText(projectBrain);
  return {
    path: join(projectPath, POINTER_FILE),
    owner: "user",
    content: on ? text : null,
    expected: text,
  };
}

export interface SessionPointerInput {
  kind: SessionKind;
  workspaceId: string;
  codeProject: { id: string; path: string } | null;
  chatsDir: string;
  names: PointerNames;
  projectBrain: string;
}

export function sessionPointer(input: SessionPointerInput): PointerFile | null {
  const { kind, codeProject, names } = input;
  if (kind === "chat") {
    const scope = codeProject?.id ?? input.workspaceId;
    const scoped = codeProject ? names : { project: null, workspace: names.workspace };
    return chatPointer(input.chatsDir, scope, scoped);
  }
  if (!codeProject) return null;
  if (kind === "folder") {
    return folderPointer(codeProject.path, input.projectBrain, Boolean(names.project));
  }
  return worktreesPointer(codeProject.path, names);
}

export type PointerAction = "write" | "remove" | "keep";

export function pointerAction(file: PointerFile, existing: string | null): PointerAction {
  if (existing === file.content) return "keep";
  const ours =
    existing === null ||
    (file.owner === "nex" ? existing.startsWith(NEX_POINTER_HEADER) : existing === file.expected);
  if (!ours) return "keep";
  if (file.content === null) return existing === null ? "keep" : "remove";
  return "write";
}
