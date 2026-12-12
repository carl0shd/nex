import { describe, expect, it } from "vite-plus/test";
import {
  contextTokensOf,
  idleCompactionAllowed,
  IDLE_COMPACT_MIN_TOKENS,
  IDLE_COMPACT_MS,
  shouldCompactIdle,
} from "@native/agents/idle-compact";

describe("contextTokensOf", () => {
  it("adds input, cache reads and cache writes of a main assistant message", () => {
    const usage = {
      input_tokens: 2,
      cache_read_input_tokens: 300,
      cache_creation_input_tokens: 40,
    };
    expect(contextTokensOf({ type: "assistant", message: { usage } })).toBe(342);
  });

  it("reads the last call when an advisor turn summed several", () => {
    const usage = {
      cache_read_input_tokens: 205_000,
      iterations: [
        { type: "message", cache_read_input_tokens: 101_000 },
        { type: "advisor_message", input_tokens: 101_000 },
        { type: "message", cache_read_input_tokens: 104_000, input_tokens: 2 },
      ],
    };
    expect(contextTokensOf({ type: "assistant", message: { usage } })).toBe(104_002);
  });

  it("skips subagent messages and other lines", () => {
    const usage = { input_tokens: 5 };
    expect(
      contextTokensOf({ type: "assistant", parent_tool_use_id: "t1", message: { usage } }),
    ).toBeNull();
    expect(contextTokensOf({ type: "result", usage })).toBeNull();
    expect(contextTokensOf({ type: "assistant", message: {} })).toBeNull();
  });
});

describe("shouldCompactIdle", () => {
  const ready = {
    waitedMs: IDLE_COMPACT_MS,
    enabled: true,
    idle: true,
    swapping: false,
    waitingMessages: false,
    contextTokens: IDLE_COMPACT_MIN_TOKENS,
  };

  it("compacts a long idle conversation", () => {
    expect(shouldCompactIdle(ready)).toBe(true);
  });

  it("leaves short, busy, moving or waiting conversations alone", () => {
    expect(shouldCompactIdle({ ...ready, contextTokens: IDLE_COMPACT_MIN_TOKENS - 1 })).toBe(false);
    expect(shouldCompactIdle({ ...ready, idle: false })).toBe(false);
    expect(shouldCompactIdle({ ...ready, swapping: true })).toBe(false);
    expect(shouldCompactIdle({ ...ready, waitingMessages: true })).toBe(false);
    expect(shouldCompactIdle({ ...ready, enabled: false })).toBe(false);
  });

  it("skips a timer that fired after the cache expired, as after the Mac slept", () => {
    expect(shouldCompactIdle({ ...ready, waitedMs: 61 * 60_000 })).toBe(false);
  });
});

describe("idleCompactionAllowed", () => {
  it("follows Claude Code's idleCompaction and autoCompactEnabled settings", () => {
    expect(idleCompactionAllowed({})).toBe(true);
    expect(idleCompactionAllowed(null)).toBe(true);
    expect(idleCompactionAllowed({ idleCompaction: false })).toBe(false);
    expect(idleCompactionAllowed({ autoCompactEnabled: false })).toBe(false);
    expect(idleCompactionAllowed({ idleCompaction: true })).toBe(true);
  });
});
