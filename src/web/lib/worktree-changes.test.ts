import { describe, expect, it } from "vite-plus/test";
import { parseWorktreePatch } from "@/lib/worktree-changes";

const PATCH = [
  "diff --git a/src/a.ts b/src/a.ts",
  "index 1111111..2222222 100644",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,2 +1,3 @@",
  " keep",
  "-old",
  "+new",
  "+more",
  "diff --git a/src/b.ts b/src/b.ts",
  "new file mode 100644",
  "index 0000000..3333333",
  "--- /dev/null",
  "+++ b/src/b.ts",
  "@@ -0,0 +1 @@",
  "+hello",
  "",
].join("\n");

describe("parseWorktreePatch", () => {
  it("lists each file with its status and line counts", () => {
    const files = parseWorktreePatch(PATCH);
    expect(
      files.map(({ path, status, added, removed }) => ({ path, status, added, removed })),
    ).toEqual([
      { path: "src/a.ts", status: "M", added: 2, removed: 1 },
      { path: "src/b.ts", status: "A", added: 1, removed: 0 },
    ]);
  });

  it("gives a file a new version when its content changes", () => {
    const [before] = parseWorktreePatch(PATCH);
    const [after] = parseWorktreePatch(PATCH.replace("+more", "+other"));
    expect(after.version).not.toBe(before.version);
  });

  it("keeps the same object for a file that did not change", () => {
    const before = parseWorktreePatch(PATCH);
    const after = parseWorktreePatch(PATCH.replace("+hello", "+bye"), before);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
  });

  it("keeps a submodule's path on its files, renamed and binary ones too", () => {
    const patch = [
      "diff --git a/oberon/src/old.ts b/oberon/src/new.ts",
      "similarity index 100%",
      "rename from oberon/src/old.ts",
      "rename to oberon/src/new.ts",
      "diff --git a/oberon/logo.png b/oberon/logo.png",
      "new file mode 100644",
      "index 0000000..4444444",
      "Binary files /dev/null and b/oberon/logo.png differ",
      "",
    ].join("\n");
    const files = parseWorktreePatch(patch);
    expect(files.map((file) => [file.path, file.diff.prevName, file.status])).toEqual([
      ["oberon/src/new.ts", "oberon/src/old.ts", "M"],
      ["oberon/logo.png", undefined, "A"],
    ]);
  });

  it("marks a file left out for its size and keeps its counts", () => {
    const patch =
      "diff --git a/big.json b/big.json\nindex 1..2 100644\n--- a/big.json\n+++ b/big.json\n";
    const [file] = parseWorktreePatch(
      patch,
      [],
      [{ path: "big.json", added: 9000, removed: 12, reason: "size" }],
    );
    expect(file).toMatchObject({ path: "big.json", added: 9000, removed: 12, omitted: "size" });
  });

  it("returns nothing for an empty patch", () => {
    expect(parseWorktreePatch("")).toEqual([]);
  });
});
