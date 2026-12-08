import { spawnSync } from "child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import {
  discardWorktreeFileChanges,
  getWorktreePatch,
  getWorktreeTotals,
  readWorktreeFileVersions,
} from "@native/git/git";

const IDENTITY = {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
};

const DIFF_HEADER = /^diff --git a\/(.+) b\/(.+)$/gm;

describe("worktree diff with submodules", () => {
  const root = mkdtempSync(join(tmpdir(), "nex-submodule-"));
  const upstream = join(root, "upstream");
  const parent = join(root, "parent");
  const sub = join(parent, "sub");
  const inner = join(root, "inner");
  const run = (cwd: string, args: string[]) => {
    const result = spawnSync("git", args, { cwd, encoding: "utf8", env: process.env });
    if (result.status !== 0) throw new Error(result.stderr);
    return result.stdout;
  };
  const write = (path: string, content: string) => writeFileSync(path, content);

  beforeAll(() => {
    // A git hook (pre-commit) exports GIT_INDEX_FILE and friends, which would point every git call here at Nex's repo.
    for (const key of Object.keys(process.env)) if (key.startsWith("GIT_")) delete process.env[key];
    Object.assign(process.env, IDENTITY);
    mkdirSync(upstream);
    mkdirSync(parent);
    mkdirSync(inner);
    run(inner, ["init", "-q", "-b", "main"]);
    write(join(inner, "i.txt"), "i\n");
    run(inner, ["add", "."]);
    run(inner, ["commit", "-qm", "init"]);
    run(upstream, ["init", "-q", "-b", "main"]);
    write(join(upstream, "a.txt"), "a\n");
    write(join(upstream, "ren.txt"), "moved along\n");
    run(upstream, ["-c", "protocol.file.allow=always", "submodule", "add", "-q", inner, "inner"]);
    run(upstream, ["add", "."]);
    run(upstream, ["commit", "-qm", "init"]);

    run(parent, ["init", "-q", "-b", "main"]);
    write(join(parent, "p.txt"), "p\n");
    run(parent, ["add", "."]);
    run(parent, ["commit", "-qm", "init"]);
    run(parent, ["-c", "protocol.file.allow=always", "submodule", "add", "-q", upstream, "sub"]);
    run(parent, ["commit", "-qm", "add sub"]);

    write(join(upstream, "upstream.txt"), "someone else's work\n");
    run(upstream, ["add", "."]);
    run(upstream, ["commit", "-qm", "upstream move"]);

    run(sub, ["fetch", "-q", "origin"]);
    run(sub, ["checkout", "-q", "origin/main"]);
    run(sub, ["-c", "protocol.file.allow=always", "submodule", "update", "-q", "--init"]);
    write(join(sub, "inner", "i.txt"), "i\nj\n");
    write(join(sub, "inner", "u.txt"), "u\n");
    write(join(sub, "local.txt"), "committed here\n");
    run(sub, ["add", "."]);
    run(sub, ["commit", "-qm", "local commit"]);
    write(join(sub, "a.txt"), "a\nx\n");
    run(sub, ["mv", "ren.txt", "moved.txt"]);
    mkdirSync(join(sub, "dir"));
    write(join(sub, "dir", "n.txt"), "n\n");
    write(join(sub, "new.txt"), "new\n");
    write(join(parent, "p.txt"), "p\nq\n");
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("lists the work inside the submodule under its path, without the gitlink or upstream", async () => {
    const { patch, tooLarge } = await getWorktreePatch(parent);
    expect(tooLarge).toBe(false);
    expect([...patch.matchAll(DIFF_HEADER)].map(([, from, to]) => [from, to])).toEqual([
      ["p.txt", "p.txt"],
      ["sub/a.txt", "sub/a.txt"],
      ["sub/local.txt", "sub/local.txt"],
      ["sub/ren.txt", "sub/moved.txt"],
      ["sub/inner/i.txt", "sub/inner/i.txt"],
      ["sub/dir/n.txt", "sub/dir/n.txt"],
      ["sub/new.txt", "sub/new.txt"],
      ["sub/inner/u.txt", "sub/inner/u.txt"],
    ]);
    expect(patch).toContain("rename from sub/ren.txt\nrename to sub/moved.txt\n");
    expect(patch).toContain("+++ b/sub/a.txt\n");
    expect(patch).not.toContain("Subproject commit");
    expect(patch).not.toContain("upstream.txt");

    const totals = await getWorktreeTotals(parent);
    expect(totals.files.map((file) => [file.path, file.status, file.added, file.removed])).toEqual([
      ["p.txt", "M", 1, 0],
      ["sub/a.txt", "M", 1, 0],
      ["sub/local.txt", "A", 1, 0],
      ["sub/moved.txt", "M", 0, 0],
      ["sub/inner/i.txt", "M", 1, 0],
      ["sub/dir/n.txt", "A", 1, 0],
      ["sub/new.txt", "A", 1, 0],
      ["sub/inner/u.txt", "A", 1, 0],
    ]);
  });

  it("reads both sides of a submodule file from the submodule's own base", async () => {
    expect(await readWorktreeFileVersions({ worktreePath: parent, path: "sub/a.txt" })).toEqual({
      oldContents: "a\n",
      newContents: "a\nx\n",
    });
    expect(
      await readWorktreeFileVersions({
        worktreePath: parent,
        path: "sub/moved.txt",
        prevPath: "sub/ren.txt",
      }),
    ).toEqual({ oldContents: "moved along\n", newContents: "moved along\n" });
    expect(
      await readWorktreeFileVersions({ worktreePath: parent, path: "sub/inner/i.txt" }),
    ).toEqual({ oldContents: "i\n", newContents: "i\nj\n" });
  });

  it("discards a submodule file in the submodule, restoring it rather than deleting it", async () => {
    await discardWorktreeFileChanges(parent, "sub/a.txt");
    expect(readFileSync(join(sub, "a.txt"), "utf8")).toBe("a\n");
    await discardWorktreeFileChanges(parent, "sub/new.txt");
    expect(existsSync(join(sub, "new.txt"))).toBe(false);
    await discardWorktreeFileChanges(parent, "sub/inner/i.txt");
    expect(readFileSync(join(sub, "inner", "i.txt"), "utf8")).toBe("i\n");
    const totals = await getWorktreeTotals(parent);
    expect(totals.files.map((file) => file.path)).toEqual([
      "p.txt",
      "sub/local.txt",
      "sub/moved.txt",
      "sub/dir/n.txt",
      "sub/inner/u.txt",
    ]);
  });

  it("keeps the gitlink line for a submodule that isn't checked out", async () => {
    const lazy = join(root, "lazy");
    run(root, ["clone", "-q", parent, lazy]);
    const moved = run(upstream, ["rev-parse", "HEAD"]).trim();
    run(lazy, ["update-index", "--cacheinfo", `160000,${moved},sub`]);
    const { patch } = await getWorktreePatch(lazy);
    expect([...patch.matchAll(DIFF_HEADER)].map(([, from]) => from)).toEqual(["sub"]);
    expect(patch).toContain(`+Subproject commit ${moved}`);
  });
});
