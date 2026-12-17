import { describe, expect, it } from "vite-plus/test";
import { pickEnvFiles } from "./env-files";

describe("pickEnvFiles", () => {
  it("copies the ignored env files the worktree lacks, outside dependencies", () => {
    const inWorktree = new Set(["oberon/.env"]);
    expect(
      pickEnvFiles(
        [".env", "oberon/.env", "triton/.env.local", "node_modules/x/.env", "README.md", ".env"],
        { inMain: () => true, inWorktree: (path) => inWorktree.has(path) },
      ),
    ).toEqual([".env", "triton/.env.local"]);
  });
});
