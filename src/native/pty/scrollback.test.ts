import { describe, expect, it } from "vite-plus/test";
import {
  MAX_SCROLLBACK,
  isPtyMark,
  replaySince,
  takeUnseen,
  trimScrollback,
} from "@native/pty/scrollback";

describe("trimScrollback", () => {
  it("keeps the buffer until it passes the batch limit", () => {
    const buffer = "x".repeat(MAX_SCROLLBACK + 10);
    expect(trimScrollback(buffer)).toBe(buffer);
  });

  it("trims back to the limit at the next line start", () => {
    const line = `${"a".repeat(99)}\n`;
    const buffer = line.repeat(16_000);
    const trimmed = trimScrollback(buffer);
    expect(trimmed.length).toBeLessThanOrEqual(MAX_SCROLLBACK);
    expect(trimmed.length).toBeGreaterThanOrEqual(MAX_SCROLLBACK - line.length);
    expect(trimmed.startsWith("a")).toBe(true);
    expect(buffer.endsWith(trimmed)).toBe(true);
  });

  it("cuts mid-line when there is no newline", () => {
    const buffer = "b".repeat(1_600_000);
    expect(trimScrollback(buffer).length).toBe(MAX_SCROLLBACK);
  });
});

describe("replaySince", () => {
  const buffer = "hello world";
  const mark = { epoch: 2, end: 111 };

  it("sends only what came after the mark", () => {
    expect(replaySince(buffer, mark, { epoch: 2, end: 106 })).toEqual({
      data: "world",
      reset: false,
    });
    expect(replaySince(buffer, mark, { epoch: 2, end: 111 })).toEqual({ data: "", reset: false });
  });

  it("resets when the mark was trimmed away", () => {
    expect(replaySince(buffer, mark, { epoch: 2, end: 50 })).toEqual({ data: buffer, reset: true });
  });

  it("resets after a restart or without a mark", () => {
    expect(replaySince(buffer, mark, { epoch: 1, end: 106 })).toEqual({
      data: buffer,
      reset: true,
    });
    expect(replaySince(buffer, mark, null)).toEqual({ data: buffer, reset: true });
  });

  it("resets when the mark is ahead of the buffer", () => {
    expect(replaySince(buffer, mark, { epoch: 2, end: 200 }).reset).toBe(true);
  });
});

describe("takeUnseen", () => {
  it("passes everything without a mark or after a restart", () => {
    expect(takeUnseen(null, "abc", { epoch: 1, end: 3 })).toEqual({
      fresh: "abc",
      seen: { epoch: 1, end: 3 },
    });
    expect(takeUnseen({ epoch: 1, end: 90 }, "abc", { epoch: 2, end: 3 })).toEqual({
      fresh: "abc",
      seen: { epoch: 2, end: 3 },
    });
  });

  it("drops a chunk already seen", () => {
    const seen = { epoch: 1, end: 10 };
    expect(takeUnseen(seen, "abc", { epoch: 1, end: 9 })).toEqual({ fresh: "", seen });
  });

  it("keeps only the unseen end of an overlapping chunk", () => {
    expect(takeUnseen({ epoch: 1, end: 10 }, "abcdef", { epoch: 1, end: 13 })).toEqual({
      fresh: "def",
      seen: { epoch: 1, end: 13 },
    });
  });

  it("passes a chunk that starts after the mark", () => {
    expect(takeUnseen({ epoch: 1, end: 10 }, "xyz", { epoch: 1, end: 13 }).fresh).toBe("xyz");
  });
});

describe("isPtyMark", () => {
  it("accepts integer marks only", () => {
    expect(isPtyMark({ epoch: 1, end: 0 })).toBe(true);
    expect(isPtyMark({ epoch: 1 })).toBe(false);
    expect(isPtyMark({ epoch: "1", end: 2 })).toBe(false);
    expect(isPtyMark(null)).toBe(false);
  });
});
