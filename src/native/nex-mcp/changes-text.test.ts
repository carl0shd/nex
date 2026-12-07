import { describe, expect, it } from "vite-plus/test";
import { changesText, diffText, parsePatch } from "@native/nex-mcp/changes-text";

const PATCH = [
  "diff --git a/src/tax.ts b/src/tax.ts",
  "index 1111111..2222222 100644",
  "--- a/src/tax.ts",
  "+++ b/src/tax.ts",
  "@@ -1,3 +1,3 @@",
  " const rate = 0.19;",
  "-export const tax = (n) => n * rate;",
  "+export const tax = (n: number) => n * rate;",
  "+export const net = (n: number) => n - tax(n);",
  "diff --git a/notes.md b/notes.md",
  "new file mode 100644",
  "--- /dev/null",
  "+++ b/notes.md",
  "@@ -0,0 +1 @@",
  "+# Notes",
  "diff --git a/old.ts b/old.ts",
  "deleted file mode 100644",
  "--- a/old.ts",
  "+++ /dev/null",
  "@@ -1,2 +0,0 @@",
  "-a",
  "--- b",
  "diff --git a/a.ts b/b.ts",
  "similarity index 100%",
  "rename from a.ts",
  "rename to b.ts",
  "diff --git a/logo.png b/logo.png",
  "Binary files a/logo.png and b/logo.png differ",
  "",
].join("\n");

describe("parsePatch", () => {
  it("reads each file's path, status and line counts", () => {
    expect(
      parsePatch(PATCH).map(({ path, status, from, added, removed }) => ({
        path,
        status,
        from,
        added,
        removed,
      })),
    ).toEqual([
      { path: "src/tax.ts", status: "modified", from: null, added: 2, removed: 1 },
      { path: "notes.md", status: "added", from: null, added: 1, removed: 0 },
      { path: "old.ts", status: "deleted", from: null, added: 0, removed: 2 },
      { path: "b.ts", status: "renamed", from: "a.ts", added: 0, removed: 0 },
      { path: "logo.png", status: "binary", from: null, added: 0, removed: 0 },
    ]);
  });

  it("reads a path with spaces without git's trailing tab", () => {
    const patch = [
      "diff --git a/my file.txt b/my file.txt",
      "--- a/my file.txt\t",
      "+++ b/my file.txt\t",
      "@@ -1 +1,2 @@",
      " a",
      "+b",
    ].join("\n");
    expect(parsePatch(patch)[0]).toMatchObject({ path: "my file.txt", added: 1 });
  });

  it("finds nothing in an empty patch", () => {
    expect(parsePatch("")).toEqual([]);
  });
});

describe("changesText", () => {
  it("sums the changes and lists every file", () => {
    expect(changesText(parsePatch(PATCH).slice(0, 2))).toBe(
      ["2 files changed, +3 −1:", "- src/tax.ts +2 −1", "- notes.md +1 −0 · new"].join("\n"),
    );
  });

  it("says when nothing changed", () => {
    expect(changesText([])).toContain("Nothing changed");
  });
});

describe("diffText", () => {
  it("cuts whole files once the text runs long", () => {
    const files = parsePatch(PATCH);
    const first = files[0]?.patch ?? "";
    expect(diffText(files, first.length + 10)).toBe(
      `${first}\n… 4 more files cut here. Ask for one file with path.`,
    );
  });

  it("cuts a single file that is too long on its own", () => {
    const [first] = parsePatch(PATCH);
    expect(diffText(first ? [first] : [], 20)).toBe(`${first?.patch.slice(0, 20)}\n… cut here.`);
  });
});
