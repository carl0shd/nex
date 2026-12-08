import { describe, expect, it } from "vite-plus/test";
import { nexNote } from "@native/agents/nex-note";
import type { SpawnContext } from "@native/agents/spawn-plan";
import type { Project, Session } from "@native/db/types";

const code = {
  id: "p1",
  name: "storefront",
  path: "/code/storefront",
  kind: "code",
  branchPrefix: "",
} as Project;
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
  it("describes a worktree conversation without its title or branch", () => {
    const note = nexNote(context({}), "Acme");
    expect(note).toContain("It is in the Acme workspace.");
    expect(note).toContain("a git worktree of the project storefront");
    expect(note).toContain("started from main");
    expect(note).toContain("Never edit /code/storefront outside your working folder.");
    expect(note).not.toContain("Secret title");
    expect(note).not.toContain("feat/a");
  });

  it("describes a plain folder task", () => {
    expect(nexNote(context({ kind: "folder" }))).toContain(
      "the project storefront itself, which is not a git repository",
    );
  });

  it("describes a conversation without a project and its folder", () => {
    const note = nexNote(context({ kind: "chat", worktreePath: "/nex/chats/w1/s1" }, general));
    expect(note).not.toContain("workspace");
    expect(note).toContain(
      "This conversation has no project. Your working folder, /nex/chats/w1/s1,",
    );
  });

  it("works directly in a project that isn't a git repository", () => {
    const note = nexNote(context({ kind: "chat", worktreePath: "/nex/chats/p1/s1" }));
    expect(note).toContain("about the project storefront at /code/storefront");
    expect(note).toContain("work in it directly");
    expect(note).not.toContain("never change it");
    expect(note).not.toContain("start_branch");
  });

  it("fences a git project's main checkout and points at start_branch", () => {
    const note = nexNote(context({ kind: "chat", worktreePath: "/nex/chats/p1/s1" }), "", true);
    expect(note).toContain("That is the user's main checkout");
    expect(note).toContain("never change it");
    expect(note).toContain("call start_branch yourself");
    expect(note).toContain("Files you create in your working folder, /nex/chats/p1/s1");
    expect(note).not.toContain("branches here start with");
    expect(note).not.toContain("work in it directly");
  });

  it("names the branch prefix Nex adds", () => {
    const prefixed = { ...code, branchPrefix: "carlos/" };
    const note = nexNote(context({ kind: "chat" }, prefixed), "", true);
    expect(note).toContain("branches here start with carlos/, which Nex adds");
  });

  it("adds the automatic run and child lines only when they apply", () => {
    expect(nexNote(context({}))).not.toContain("automatic run");
    const note = nexNote(context({ runTrigger: "schedule", parentId: "parent" }));
    expect(note).toContain("This is an automatic run.");
    expect(note).toContain("Your final answer is sent back to it.");
    expect(nexNote(context({ runTrigger: "manual" }))).not.toContain("automatic run");
  });
});
