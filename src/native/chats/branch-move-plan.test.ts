import { describe, expect, it } from "vite-plus/test";
import { claudeCopyPlan, encodeCwd } from "@native/agents/session-copy";
import {
  isBranchMove,
  moveAnnouncement,
  moveTail,
  type BranchMove,
} from "@native/chats/branch-move-plan";

const move: BranchMove = {
  branch: "carlos/fix-tax",
  base: "main",
  name: "fix-tax",
  worktreePath: "/code/shop/.worktrees/fix-tax",
  envSlug: "fix-tax",
  forced: false,
  stage: "announce",
};
const project = { name: "shop", path: "/code/shop" };

describe("moveAnnouncement", () => {
  it("opens and closes the Nex block around the move", () => {
    const lines = moveAnnouncement(move, project, "continue").split("\n");
    expect(lines[0]).toBe("[Nex: moved to carlos/fix-tax from main]");
    expect(lines[1]).toContain(
      "You now work in /code/shop/.worktrees/fix-tax, a git worktree of shop on the branch carlos/fix-tax.",
    );
    expect(lines[1]).toContain("Paths under /code/shop that you read before");
    expect(lines[2]).toBe("[/Nex]");
  });

  it("ends with the tail that fits how the move happened", () => {
    expect(moveAnnouncement(move, project, moveTail(move, true))).toContain(
      "Continue with what you were about to do.",
    );
    expect(moveAnnouncement(move, project, moveTail({ forced: true }, false))).toContain(
      "The user moved this conversation themselves. Then answer the message below.",
    );
    const answer = moveAnnouncement(move, project, moveTail(move, false));
    expect(answer).toContain("never edit the main checkout. Then answer the message below.");
    expect(answer).not.toContain("themselves");
  });

  it("reads back only well-formed moves", () => {
    expect(isBranchMove(move)).toBe(true);
    expect(isBranchMove({ ...move, stage: "done" })).toBe(false);
    expect(isBranchMove(null)).toBe(false);
  });
});

describe("claudeCopyPlan", () => {
  it("copies each session file and folder in every config root", () => {
    const plan = claudeCopyPlan({
      roots: ["/acct", "/home/.claude"],
      ids: ["c2", "c1", "", "c2"],
      fromCwd: "/nex/chats/p1/s1",
      toCwd: "/code/shop/.worktrees/fix-tax",
    });
    const from = `/acct/projects/${encodeCwd("/nex/chats/p1/s1")}`;
    const to = `/acct/projects/${encodeCwd("/code/shop/.worktrees/fix-tax")}`;
    expect(plan).toHaveLength(8);
    expect(plan.slice(0, 4)).toEqual([
      { from: `${from}/c2.jsonl`, to: `${to}/c2.jsonl` },
      { from: `${from}/c2`, to: `${to}/c2` },
      { from: `${from}/c1.jsonl`, to: `${to}/c1.jsonl` },
      { from: `${from}/c1`, to: `${to}/c1` },
    ]);
    expect(plan[4].from.startsWith("/home/.claude/projects/")).toBe(true);
  });

  it("copies nothing when the folder doesn't change", () => {
    expect(claudeCopyPlan({ roots: ["/r"], ids: ["c1"], fromCwd: "/a/b", toCwd: "/a/b" })).toEqual(
      [],
    );
  });
});
