import { describe, expect, it } from "vite-plus/test";
import { parsePatchFiles } from "@pierre/diffs";
import { MAX_SHOWN_FILE_LINES, MAX_SHOWN_LINES, trimLargeFiles } from "@native/git/patch-trim";

const header = (path: string) =>
  `diff --git a/${path} b/${path}\nindex 111..222 100644\n--- a/${path}\n+++ b/${path}\n`;

const section = (path: string, added: number, removed = 0) =>
  `${header(path)}@@ -1,${removed} +1,${added} @@\n${"-old\n".repeat(removed)}${"+new\n".repeat(added)}`;

describe("trimLargeFiles", () => {
  it("leaves a patch of small files as it is", () => {
    const patch = section("a.ts", 3, 1) + section("b.ts", 2);
    expect(trimLargeFiles(patch)).toEqual({ patch, omitted: [] });
  });

  it("keeps only the header of a file past the line limit, with its counts", () => {
    const big = section("pnpm-lock.yaml", MAX_SHOWN_FILE_LINES, 5);
    const patch = section("a.ts", 1) + big + section("b.ts", 1);
    const result = trimLargeFiles(patch);
    expect(result.omitted).toEqual([
      { path: "pnpm-lock.yaml", added: MAX_SHOWN_FILE_LINES, removed: 5, reason: "size" },
    ]);
    expect(result.patch).toBe(section("a.ts", 1) + header("pnpm-lock.yaml") + section("b.ts", 1));
  });

  it("names a deleted file by its old path", () => {
    const patch =
      "diff --git a/gone.json b/gone.json\ndeleted file mode 100644\n--- a/gone.json\n+++ /dev/null\n" +
      `@@ -1,${MAX_SHOWN_FILE_LINES + 1} +0,0 @@\n${"-x\n".repeat(MAX_SHOWN_FILE_LINES + 1)}`;
    expect(trimLargeFiles(patch).omitted).toEqual([
      { path: "gone.json", added: 0, removed: MAX_SHOWN_FILE_LINES + 1, reason: "size" },
    ]);
  });

  it("counts removed lines that start with dashes", () => {
    const body = "---- divider\n".repeat(MAX_SHOWN_FILE_LINES + 1);
    const patch = `${header("notes.md")}@@ -1,1 +1,1 @@\n${body}`;
    expect(trimLargeFiles(patch).omitted[0]?.removed).toBe(MAX_SHOWN_FILE_LINES + 1);
  });

  it("keeps binary files and a file with a quoted name", () => {
    const binary =
      "diff --git a/logo.png b/logo.png\nindex 1..2\nBinary files a/logo.png and b/logo.png differ\n";
    const quoted = `diff --git "a/tab\\tname" "b/tab\\tname"\n--- "a/tab\\tname"\n+++ "b/tab\\tname"\n@@ -0,0 +1,${MAX_SHOWN_FILE_LINES + 1} @@\n${"+x\n".repeat(MAX_SHOWN_FILE_LINES + 1)}`;
    const patch = binary + quoted;
    expect(trimLargeFiles(patch)).toEqual({ patch, omitted: [] });
  });

  it("names a file with a space as the viewer does", () => {
    const patch = `diff --git a/my file.txt b/my file.txt\nnew file mode 100644\n--- /dev/null\n+++ b/my file.txt\t\n@@ -0,0 +1,${MAX_SHOWN_FILE_LINES + 1} @@\n${"+x\n".repeat(MAX_SHOWN_FILE_LINES + 1)}`;
    const [omitted] = trimLargeFiles(patch).omitted;
    const [parsed] = parsePatchFiles(patch).flatMap((file) => file.files);
    expect(omitted?.path).toBe(parsed?.name);
  });

  it("leaves out every file after the budget is spent", () => {
    const perFile = 2000;
    const fit = MAX_SHOWN_LINES / perFile;
    const paths = Array.from({ length: fit + 3 }, (_, index) => `f${index}.ts`);
    const patch = paths.map((path) => section(path, perFile)).join("") + section("tiny.ts", 1);
    const { omitted } = trimLargeFiles(patch);
    expect(omitted.map((file) => file.path)).toEqual([...paths.slice(fit), "tiny.ts"]);
    expect(omitted.every((file) => file.reason === "budget")).toBe(true);
  });
});
