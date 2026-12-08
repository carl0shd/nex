import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { readFolderEntries } from "@native/git/folder-entries";

describe("readFolderEntries", () => {
  const root = mkdtempSync(join(tmpdir(), "nex-folder-"));
  const write = (path: string) => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), "");
  };

  beforeAll(() => {
    write("notes.md");
    write("docs/guide.md");
    write("docs/images/cover.png");
    write("a/b/c/d/e/f/too-deep.md");
    write("a/b/c/d/e/deep.md");
    write(".hidden/secret.md");
    write(".env");
    write("node_modules/pkg/index.js");
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("lists folders and files, skipping dotfiles, node_modules and anything too deep", async () => {
    const entries = await readFolderEntries(root);
    const files = entries.filter((entry) => entry.type === "file").map((entry) => entry.path);
    const folders = entries.filter((entry) => entry.type === "folder").map((entry) => entry.path);
    expect(files.sort()).toEqual([
      "a/b/c/d/e/deep.md",
      "docs/guide.md",
      "docs/images/cover.png",
      "notes.md",
    ]);
    expect(folders).toContain("docs/images");
    expect(folders).not.toContain("node_modules");
    expect(folders).not.toContain("a/b/c/d/e/f");
  });

  it("stops at the file cap", async () => {
    const entries = await readFolderEntries(root, 2);
    expect(entries.filter((entry) => entry.type === "file")).toHaveLength(2);
  });
});
