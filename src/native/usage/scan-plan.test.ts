import { describe, expect, it } from "vite-plus/test";
import {
  chunked,
  FULL_SCAN_EVERY_MS,
  fullScanDue,
  stalePaths,
  transcriptChange,
} from "@native/usage/scan-plan";

describe("transcriptChange", () => {
  const root = "/u/.claude/projects";

  it("maps a session transcript to its full path", () => {
    expect(transcriptChange(root, "-Users-me-app/abc.jsonl")).toEqual({
      kind: "file",
      path: "/u/.claude/projects/-Users-me-app/abc.jsonl",
    });
  });

  it("maps a subagent transcript to its full path", () => {
    expect(transcriptChange(root, "-Users-me-app/abc/subagents/agent-1.jsonl")).toEqual({
      kind: "file",
      path: "/u/.claude/projects/-Users-me-app/abc/subagents/agent-1.jsonl",
    });
  });

  it("maps a workflow agent's transcript but not the workflow journal", () => {
    expect(
      transcriptChange(root, "-Users-me-app/abc/subagents/workflows/wf_1/agent-2.jsonl"),
    ).toEqual({
      kind: "file",
      path: "/u/.claude/projects/-Users-me-app/abc/subagents/workflows/wf_1/agent-2.jsonl",
    });
    expect(
      transcriptChange(root, "-Users-me-app/abc/subagents/workflows/wf_1/journal.jsonl"),
    ).toBeNull();
  });

  it("ignores folders and other files", () => {
    expect(transcriptChange(root, "-Users-me-app/abc/subagents/agent-1.meta.json")).toBeNull();
    expect(transcriptChange(root, "-Users-me-app/abc/tool-results/x.jsonl")).toBeNull();
    expect(transcriptChange(root, "-Users-me-app")).toBeNull();
    expect(transcriptChange(root, "-Users-me-app/abc.meta.json")).toBeNull();
    expect(transcriptChange(root, "stray.jsonl")).toBeNull();
  });

  it("asks for a full scan when the watcher gives no name", () => {
    expect(transcriptChange(root, null)).toEqual({ kind: "unknown" });
  });
});

describe("stalePaths", () => {
  it("keeps only the stored paths that were not seen", () => {
    expect(stalePaths(["a", "b", "c"], new Set(["b"]))).toEqual(["a", "c"]);
    expect(stalePaths([], new Set(["b"]))).toEqual([]);
  });
});

describe("chunked", () => {
  it("splits into chunks of at most the given size", () => {
    expect(chunked([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunked([], 2)).toEqual([]);
  });
});

describe("fullScanDue", () => {
  it("runs a full scan first, then once an hour", () => {
    expect(fullScanDue(0, 1_000)).toBe(true);
    expect(fullScanDue(1_000, 1_000 + FULL_SCAN_EVERY_MS - 1)).toBe(false);
    expect(fullScanDue(1_000, 1_000 + FULL_SCAN_EVERY_MS)).toBe(true);
  });

  it("runs one when the clock went back", () => {
    expect(fullScanDue(5_000, 1_000)).toBe(true);
  });
});
