import { describe, expect, it } from "vite-plus/test";
import {
  agentEnvironmentNote,
  idleToPause,
  MAX_SLUG,
  pauseAfterMs,
  slugSource,
  taskSlug,
  type IdleCandidate,
} from "./task-env-plan";

const candidate = (overrides: Partial<IdleCandidate>): IdleCandidate => ({
  sessionId: "a",
  status: "running",
  lastActiveAt: 0,
  viewing: false,
  agentRunning: false,
  ...overrides,
});

describe("task environment slug", () => {
  it("is short, DNS safe and unique", () => {
    expect(taskSlug("Fix login redirect", new Set())).toBe("fix-login-redirect");
    expect(taskSlug("Fix login redirect", new Set(["fix-login-redirect"]))).toBe(
      "fix-login-redirect-2",
    );
    const long = taskSlug("Rename every user table to accounts", new Set());
    expect(long.length).toBeLessThanOrEqual(MAX_SLUG);
    expect(long).toMatch(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/);
    expect(taskSlug("Rename every user table to accounts", new Set([long])).endsWith("-2")).toBe(
      true,
    );
  });

  it("starts from the task's name without the number a taken branch added", () => {
    expect(slugSource("testing-new-env-2", "testing new env")).toBe("testing-new-env");
    expect(slugSource("fix-issue-42", "Fix issue 42")).toBe("fix-issue-42");
    expect(slugSource("python-3-2", "Python 3")).toBe("python-3");
    expect(slugSource("fix-login", "Fix login")).toBe("fix-login");
  });

  it("never takes a name the check uses", () => {
    expect(taskSlug("check-ci", new Set())).toBe("t-check-ci");
    expect(taskSlug("¿?", new Set())).toBe("task");
  });
});

describe("idle pause", () => {
  const minutes = (value: number) => value * 60_000;

  it("reads the preference with a safe default", () => {
    expect(pauseAfterMs("30")).toBe(30 * 60_000);
    expect(pauseAfterMs(undefined)).toBe(15 * 60_000);
    expect(pauseAfterMs("never")).toBeNull();
    expect(pauseAfterMs("0")).toBeNull();
  });

  it("pauses environments nobody looked at or worked in for long enough", () => {
    const now = minutes(60);
    const all = [
      candidate({ sessionId: "old", lastActiveAt: minutes(10) }),
      candidate({ sessionId: "recent", lastActiveAt: minutes(55) }),
      candidate({ sessionId: "open", lastActiveAt: 0, viewing: true }),
      candidate({ sessionId: "working", lastActiveAt: 0, agentRunning: true }),
      candidate({ sessionId: "paused", lastActiveAt: 0, status: "paused" }),
      candidate({ sessionId: "down", lastActiveAt: 0, status: "down" }),
    ];
    expect(idleToPause(all, now, minutes(15))).toEqual(["old", "down"]);
    expect(idleToPause(all, now, null)).toEqual([]);
  });
});

describe("agent note", () => {
  it("names the compose project and the worktree", () => {
    const note = agentEnvironmentNote("nex-fix-login", "/repo/.worktrees/fix-login");
    expect(note).toContain("`-p nex-fix-login`");
    expect(note).toContain("127.0.0.1::8000");
    expect(note).toContain("run them from /repo/.worktrees/fix-login");
    expect(note).toContain("/repo/.worktrees/fix-login/compose.nex.yaml");
    expect(note).toContain("`ports: !reset []`");
  });
});
