import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { isInside, resolveInside } from "./files";

let base: string;
let root: string;

beforeAll(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), "nex-inside-")));
  root = join(base, "nex-dir");
  mkdirSync(join(root, "chats"), { recursive: true });
  mkdirSync(join(base, "nex-dir2"));
  writeFileSync(join(root, "chats", "a.png"), "a");
  writeFileSync(join(base, "nex-dir2", "secret.txt"), "s");
  writeFileSync(join(base, "outside.txt"), "o");
  symlinkSync(join(base, "outside.txt"), join(root, "chats", "link.txt"));
});

afterAll(() => rmSync(base, { recursive: true, force: true }));

describe("files inside the Nex folder", () => {
  it("compares whole path segments", () => {
    expect(isInside("/nex-dir", "/nex-dir/a.png")).toBe(true);
    expect(isInside("/nex-dir", "/nex-dir2/a.png")).toBe(false);
    expect(isInside("/nex-dir", "/nex-dir")).toBe(false);
    expect(isInside("/nex-dir", "/nex-dir/../etc/passwd")).toBe(false);
    expect(isInside("/nex-dir", "/nex-dir/..notes")).toBe(true);
    expect(isInside("/nex-dir", "relative/a.png")).toBe(false);
  });

  it("resolves real files inside and refuses the rest", async () => {
    expect(await resolveInside(root, join(root, "chats", "a.png"))).toBe(
      join(root, "chats", "a.png"),
    );
    expect(await resolveInside(root, join(root, "chats", "..", "..", "outside.txt"))).toBeNull();
    expect(await resolveInside(root, join(base, "nex-dir2", "secret.txt"))).toBeNull();
    expect(await resolveInside(root, join(root, "chats", "link.txt"))).toBeNull();
    expect(await resolveInside(root, join(root, "missing.png"))).toBeNull();
  });
});
