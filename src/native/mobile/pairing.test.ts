import { describe, expect, it } from "vite-plus/test";
import {
  CODE_TTL_MS,
  checkCode,
  isLocked,
  LOCK_MS,
  normalizeCode,
  PREVIOUS_GRACE_MS,
  rotateIfDue,
  startPairing,
  type PairingState,
} from "./pairing";

function counter(start = 1) {
  let next = start;
  return (max: number) => next++ % max;
}

describe("pairing codes", () => {
  it("are always six digits, zero-padded", () => {
    expect(startPairing(0, () => 42).code).toBe("000042");
    expect(startPairing(0, () => 999_999).code).toBe("999999");
  });

  it("normalizes what the phone typed", () => {
    expect(normalizeCode("482 913")).toBe("482913");
    expect(normalizeCode(" 48-29 13 ")).toBe("482913");
  });

  it("accept the current code and never the same one twice", () => {
    const rand = counter(100);
    const state = startPairing(0, rand);
    const result = checkCode(state, state.code, 1000, rand);
    expect(result.ok).toBe(true);
    expect(result.state.code).not.toBe(state.code);
    expect(checkCode(result.state, state.code, 2000, rand).ok).toBe(false);
  });

  it("rotate every minute and keep the previous code for ten seconds", () => {
    const rand = counter(100);
    const state = startPairing(0, rand);
    const rotated = rotateIfDue(state, CODE_TTL_MS, rand);
    expect(rotated.code).not.toBe(state.code);
    expect(checkCode(rotated, state.code, CODE_TTL_MS + 5_000, rand).ok).toBe(true);
    expect(checkCode(rotated, state.code, CODE_TTL_MS + PREVIOUS_GRACE_MS, rand).ok).toBe(false);
  });

  it("expire when nobody rotates them in time", () => {
    const rand = counter(100);
    const state = startPairing(0, rand);
    const late = CODE_TTL_MS + PREVIOUS_GRACE_MS + 1;
    expect(checkCode(state, state.code, late, rand).ok).toBe(false);
  });

  it("rotate after five wrong tries, without a grace for the old code", () => {
    const rand = counter(100);
    let state: PairingState = startPairing(0, rand);
    const first = state.code;
    for (let attempt = 0; attempt < 5; attempt++) {
      const result = checkCode(state, "999999", 1000 + attempt, rand);
      expect(result.ok).toBe(false);
      state = result.state;
    }
    expect(state.code).not.toBe(first);
    expect(state.previous).toBeUndefined();
    expect(checkCode(state, first, 2000, rand).ok).toBe(false);
  });

  it("lock pairing for five minutes after ten failures in ten minutes", () => {
    const rand = counter(100);
    let state: PairingState = startPairing(0, rand);
    let last: ReturnType<typeof checkCode> | null = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      last = checkCode(state, "999999", 1000 + attempt, rand);
      state = last.state;
    }
    expect(last?.ok).toBe(false);
    expect(last && !last.ok && last.error).toBe("locked");
    expect(isLocked(state, 2000)).toBe(true);
    const blocked = checkCode(state, state.code, 2000, rand);
    expect(!blocked.ok && blocked.error).toBe("locked");

    const later = 1009 + LOCK_MS;
    expect(isLocked(state, later)).toBe(false);
    const fresh = rotateIfDue(state, later, rand);
    expect(checkCode(fresh, fresh.code, later, rand).ok).toBe(true);
  });

  it("forget failures older than ten minutes", () => {
    const rand = counter(100);
    let state: PairingState = startPairing(0, rand);
    for (let attempt = 0; attempt < 9; attempt++) {
      state = checkCode(state, "999999", attempt, rand).state;
    }
    const result = checkCode(state, "999999", 10 * 60_000 + 100, rand);
    expect(!result.ok && result.error).toBe("wrong");
  });

  it("carry the lock into a new pairing", () => {
    const state = startPairing(0, () => 1, { failures: [], lockedUntil: 5000 });
    expect(isLocked(state, 1000)).toBe(true);
    const result = checkCode(state, state.code, 1000, () => 2);
    expect(!result.ok && result.error).toBe("locked");
  });
});
