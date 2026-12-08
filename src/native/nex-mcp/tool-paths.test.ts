import { describe, expect, it } from "vite-plus/test";
import { pathInside, patchTouches, viewsFor } from "@native/nex-mcp/tool-paths";

describe("pathInside", () => {
  it("turns relative and absolute paths into folder-relative ones", () => {
    expect(pathInside("/w/task", "src/tax.ts")).toBe("src/tax.ts");
    expect(pathInside("/w/task", "/w/task/src/tax.ts")).toBe("src/tax.ts");
    expect(pathInside("/w/task", "./src/../tax.ts")).toBe("tax.ts");
    expect(pathInside("/w/task", "..notes.md")).toBe("..notes.md");
  });

  it("refuses the folder itself and anything outside it", () => {
    expect(pathInside("/w/task", "")).toBeNull();
    expect(pathInside("/w/task", "../other/file.ts")).toBeNull();
    expect(pathInside("/w/task", "/etc/hosts")).toBeNull();
    expect(pathInside("/w/task", "/w/task-2/file.ts")).toBeNull();
  });
});

describe("patchTouches", () => {
  const patch = [
    "diff --git a/src/tax.ts b/src/tax.ts",
    "index 1..2 100644",
    "--- a/src/tax.ts",
    "+++ b/src/tax.ts",
    "@@ -1 +1 @@",
    "-a",
    "+b",
    "diff --git a/old.ts b/renamed.ts",
    "diff --git a/notes.md b/notes.md",
    "new file mode 100644",
    "--- /dev/null",
    "+++ b/notes.md",
  ].join("\n");

  it("finds changed, renamed and new files", () => {
    expect(patchTouches(patch, "src/tax.ts")).toBe(true);
    expect(patchTouches(patch, "renamed.ts")).toBe(true);
    expect(patchTouches(patch, "old.ts")).toBe(true);
    expect(patchTouches(patch, "notes.md")).toBe(true);
  });

  it("ignores files the patch doesn't touch", () => {
    expect(patchTouches(patch, "tax.ts")).toBe(false);
    expect(patchTouches("", "src/tax.ts")).toBe(false);
  });
});

describe("viewsFor", () => {
  it("gives chats files and tasks changes", () => {
    expect(viewsFor("chat")).toContain("files");
    expect(viewsFor("chat")).not.toContain("changes");
    expect(viewsFor("worktree")).toContain("changes");
    expect(viewsFor("folder")).not.toContain("files");
    expect(viewsFor("worktree", true)).toEqual(expect.arrayContaining(["changes", "files"]));
  });
});
