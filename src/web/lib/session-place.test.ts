import { describe, expect, it } from "vite-plus/test";
import type { Project, Session, Workspace } from "@native/db/types";
import {
  filesFolder,
  isAutomatic,
  isChat,
  sessionPlace,
  wasConversation,
} from "@/lib/session-place";

const workspace = { id: "w1", name: "Acme" } as Workspace;
const code = { id: "p1", workspaceId: "w1", name: "storefront", kind: "code" } as Project;
const general = { id: "g1", workspaceId: "w1", name: "General", kind: "general" } as Project;
const source = { workspaces: [workspace], projects: [code], generalProjects: [general] };

describe("sessionPlace", () => {
  it("finds the workspace and project of a task", () => {
    expect(sessionPlace({ projectId: "p1" }, source)).toEqual({ workspace, project: code });
  });

  it("finds the workspace of a loose chat and gives no project", () => {
    expect(sessionPlace({ projectId: "g1" }, source)).toEqual({ workspace, project: null });
  });

  it("gives nothing for an unknown project or workspace", () => {
    expect(sessionPlace({ projectId: "nope" }, source)).toBeNull();
    expect(sessionPlace({ projectId: "p1" }, { ...source, workspaces: [] })).toBeNull();
  });
});

describe("session kinds", () => {
  it("tells chats and automatic runs apart", () => {
    expect(isChat({ kind: "chat" } as Session)).toBe(true);
    expect(isChat({ kind: "folder" } as Session)).toBe(false);
    expect(isAutomatic({ runTrigger: "interval" })).toBe(true);
    expect(isAutomatic({ runTrigger: "manual" })).toBe(false);
    expect(isAutomatic({ runTrigger: null })).toBe(false);
  });
});

describe("wasConversation", () => {
  it("knows a branch that started as a conversation by its notes", () => {
    expect(wasConversation({ id: "s1", kind: "worktree", notesPath: "/nex/notes/s1.md" })).toBe(
      true,
    );
  });

  it("leaves tasks made on a branch and unbranched conversations out", () => {
    expect(
      wasConversation({
        id: "s2",
        kind: "worktree",
        notesPath: "/nex/sessions/p1/fix-tax/TASK_NOTES.md",
      }),
    ).toBe(false);
    expect(wasConversation({ id: "s3", kind: "chat", notesPath: "/nex/notes/s3.md" })).toBe(false);
  });
});

describe("filesFolder", () => {
  it("keeps a branched conversation's files in its chat folder", () => {
    expect(
      filesFolder({
        id: "s1",
        kind: "worktree",
        notesPath: "/nex/notes/s1.md",
        projectId: "p1",
        worktreePath: "/repo/.worktrees/fix-tax",
      }),
    ).toBe("/nex/chats/p1/s1");
  });

  it("uses the working folder of a conversation that hasn't branched", () => {
    expect(
      filesFolder({
        id: "s3",
        kind: "chat",
        notesPath: "/nex/notes/s3.md",
        projectId: "p1",
        worktreePath: "/nex/chats/p1/s3",
      }),
    ).toBe("/nex/chats/p1/s3");
  });
});
