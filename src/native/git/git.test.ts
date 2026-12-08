import { spawnSync } from "child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import {
  getWorktreePatch,
  getWorktreeTotals,
  isGitCheckout,
  parseSubmodules,
  sameRemote,
} from "@native/git/git";

describe("submodules", () => {
  it("reads every submodule's path and remote git config lists", () => {
    const listed = [
      "submodule.triton.path triton",
      "submodule.triton.url git@github.com:acme/triton.git",
      "submodule.libs/ui.path packages/ui",
      "submodule.orphan.url https://example.com/orphan",
      "",
    ].join("\n");
    expect(parseSubmodules(listed)).toEqual([
      { name: "triton", path: "triton", url: "git@github.com:acme/triton.git" },
      { name: "libs/ui", path: "packages/ui" },
    ]);
    expect(parseSubmodules("")).toEqual([]);
  });

  it("treats a remote with or without .git as the same one", () => {
    expect(sameRemote("git@github.com:acme/oberon.git")).toBe(
      sameRemote("git@github.com:acme/oberon/"),
    );
  });
});

describe("worktree diff", () => {
  const repo = mkdtempSync(join(tmpdir(), "nex-diff-"));
  const run = (args: string[]) =>
    spawnSync("git", args, { cwd: repo, encoding: "utf8", env: process.env }).stdout;

  beforeAll(() => {
    process.env.GIT_CONFIG_GLOBAL = "/dev/null";
    process.env.GIT_CONFIG_NOSYSTEM = "1";
    run(["init", "-q"]);
    writeFileSync(join(repo, "kept.txt"), "one\ntwo\n");
    run(["add", "."]);
    run(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init"]);
    writeFileSync(join(repo, "kept.txt"), "one\nthree\n");
    writeFileSync(join(repo, "new.txt"), "hello\nworld");
    writeFileSync(join(repo, "blob.bin"), Buffer.from([1, 0, 2]));
    writeFileSync(join(repo, 'say "hi".txt'), "quoted\n");
  });

  afterAll(() => rmSync(repo, { recursive: true, force: true }));

  it("matches git for tracked and untracked work, one patch per new file", async () => {
    const untracked = ["blob.bin", "new.txt", 'say "hi".txt'];
    const expected = [
      run(["-c", "core.quotepath=false", "diff", "HEAD"]),
      ...untracked.map((file) =>
        run(["-c", "core.quotepath=false", "diff", "--no-index", "--", "/dev/null", file]),
      ),
    ].join("");
    const { patch, tooLarge } = await getWorktreePatch(repo);
    expect(patch).toBe(expected);
    expect(tooLarge).toBe(false);
    const totals = await getWorktreeTotals(repo);
    expect(totals.files.map((file) => [file.path, file.added, file.removed])).toEqual([
      ["kept.txt", 1, 1],
      ["blob.bin", 0, 0],
      ["new.txt", 2, 0],
      ['say "hi".txt', 1, 0],
    ]);
  });

  it("says a worktree with too many new files is too large to count", async () => {
    const crowded = mkdtempSync(join(tmpdir(), "nex-crowded-"));
    spawnSync("git", ["init", "-q"], { cwd: crowded });
    for (let index = 0; index < 205; index++) writeFileSync(join(crowded, `f${index}`), "x\n");
    try {
      const totals = await getWorktreeTotals(crowded);
      expect(totals.tooLarge).toBe(true);
      expect(totals.files).toHaveLength(200);
      expect((await getWorktreePatch(crowded)).tooLarge).toBe(true);
    } finally {
      rmSync(crowded, { recursive: true, force: true });
    }
  });
});

describe("isGitCheckout", () => {
  it("finds a .git folder or file in the folder or above it", () => {
    const root = mkdtempSync(join(tmpdir(), "nex-checkout-"));
    try {
      mkdirSync(join(root, "repo", ".git"), { recursive: true });
      mkdirSync(join(root, "repo", "packages", "web"), { recursive: true });
      mkdirSync(join(root, "worktree"), { recursive: true });
      writeFileSync(join(root, "worktree", ".git"), "gitdir: ../repo/.git/worktrees/w\n");
      mkdirSync(join(root, "plain"), { recursive: true });
      expect(isGitCheckout(join(root, "repo"))).toBe(true);
      expect(isGitCheckout(join(root, "repo", "packages", "web"))).toBe(true);
      expect(isGitCheckout(join(root, "worktree"))).toBe(true);
      expect(isGitCheckout(join(root, "plain"))).toBe(isGitCheckout(tmpdir()));
      expect(isGitCheckout("")).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
