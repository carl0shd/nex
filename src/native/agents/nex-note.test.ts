import { describe, expect, it } from "vite-plus/test";
import { nexNote } from "@native/agents/nex-note";
import type { SpawnContext } from "@native/agents/spawn-plan";
import type { Project, Session } from "@native/db/types";

const code = { id: "p1", name: "storefront", path: "/code/storefront", kind: "code" } as Project;
const general = { id: "g1", name: "General", path: "/nex/chats/w1", kind: "general" } as Project;

const context = (session: Partial<Session>, project: Project = code): SpawnContext => ({
  session: {
    id: "s1",
    kind: "worktree",
    worktreePath: "/code/storefront/.worktrees/a",
    baseBranch: "main",
    branch: "feat/a",
    title: "Secret title",
    runTrigger: null,
    parentId: null,
    ...session,
  } as Session,
  project,
  codeProject: project.kind === "general" ? null : project,
  workspaceId: "w1",
  account: null,
  agentSessionId: "c1",
});

describe("nexNote", () => {
  it("describes a worktree task without its title or branch", () => {
    const note = nexNote(context({}), "Acme");
    expect(note).toContain("This conversation is a task in the Acme workspace.");
    expect(note).toContain("a git worktree of the project storefront");
    expect(note).toContain("started from main");
    expect(note).not.toContain("Secret title");
    expect(note).not.toContain("feat/a");
  });

  it("describes a plain folder task", () => {
    expect(nexNote(context({ kind: "folder" }))).toContain(
      "the project storefront itself, which is not a git repository",
    );
  });

  it("describes a loose chat and its folder", () => {
    const note = nexNote(context({ kind: "chat", worktreePath: "/nex/chats/w1/s1" }, general));
    expect(note).toContain("This conversation is a chat.");
    expect(note).toContain("This chat has no project. Your working folder, /nex/chats/w1/s1,");
  });

  it("warns a project chat that it sees the real checkout", () => {
    const note = nexNote(context({ kind: "chat", worktreePath: "/nex/chats/p1/s1" }));
    expect(note).toContain("about the project storefront at /code/storefront");
    expect(note).toContain("ask before you change anything");
  });

  it("adds the automatic run and child lines only when they apply", () => {
    expect(nexNote(context({}))).not.toContain("automatic run");
    const note = nexNote(context({ runTrigger: "schedule", parentId: "parent" }));
    expect(note).toContain("This is an automatic run.");
    expect(note).toContain("Your final answer is sent back to it.");
    expect(nexNote(context({ runTrigger: "manual" }))).not.toContain("automatic run");
  });
});
