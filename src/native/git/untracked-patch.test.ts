import { spawnSync } from "child_process";
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { gitQuotes, untrackedPatch, type UntrackedFile } from "@native/git/untracked-patch";

const dir = mkdtempSync(join(tmpdir(), "nex-untracked-"));
const isolated = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

function gitPatch(path: string): string {
  const result = spawnSync(
    "git",
    ["-c", "core.quotepath=false", "diff", "--no-index", "--", "/dev/null", path],
    { cwd: dir, env: isolated, encoding: "utf8" },
  );
  return result.stdout;
}

function file(path: string, content: string | Uint8Array, executable = false): UntrackedFile {
  writeFileSync(join(dir, path), content);
  if (executable) chmodSync(join(dir, path), 0o755);
  const bytes = typeof content === "string" ? Buffer.from(content) : content;
  return { kind: "file", content: bytes, executable };
}

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("untracked patch", () => {
  const cases: [string, () => UntrackedFile][] = [
    ["text.txt", () => file("text.txt", "a\nb\n")],
    ["one-line.txt", () => file("one-line.txt", "hello\n")],
    ["no-newline.txt", () => file("no-newline.txt", "first\nlast")],
    ["empty.txt", () => file("empty.txt", "")],
    ["blank.txt", () => file("blank.txt", "\n")],
    ["crlf.txt", () => file("crlf.txt", "a\r\nb\r\n")],
    ["bin.dat", () => file("bin.dat", Buffer.from([120, 0, 121]))],
    ["run.sh", () => file("run.sh", "#!/bin/sh\necho hi\n", true)],
    ["with space.txt", () => file("with space.txt", "hi\n")],
    ["ñame.txt", () => file("ñame.txt", "ü\n")],
    [
      "link",
      () => {
        symlinkSync("text.txt", join(dir, "link"));
        return { kind: "link", target: "text.txt" };
      },
    ],
  ];

  it.each(cases)("matches git for %s", (path, make) => {
    const made = make();
    expect(untrackedPatch(path, made)).toBe(gitPatch(path));
  });

  it("leaves names git would quote to git", () => {
    expect(gitQuotes('say "hi".txt')).toBe(true);
    expect(gitQuotes("back\\slash")).toBe(true);
    expect(gitQuotes("tab\tname")).toBe(true);
    expect(gitQuotes("ñame with space.txt")).toBe(false);
  });
});
