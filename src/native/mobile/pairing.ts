import { timingSafeEqual } from "crypto";

export const CODE_LENGTH = 6;
export const CODE_TTL_MS = 60_000;
export const PREVIOUS_GRACE_MS = 10_000;
export const WRONG_PER_CODE = 5;
export const FAILURE_WINDOW_MS = 10 * 60_000;
export const FAILURE_LIMIT = 10;
export const LOCK_MS = 5 * 60_000;

export type RandomInt = (max: number) => number;

export interface PairingState {
  code: string;
  previous?: string;
  expiresAt: number;
  previousUntil?: number;
  wrongForCode: number;
  failures: number[];
  lockedUntil?: number;
}

export type PairingCarry = Pick<PairingState, "failures" | "lockedUntil">;

export type CheckResult =
  | { ok: true; state: PairingState }
  | { ok: false; state: PairingState; error: "wrong" | "locked" };

export const normalizeCode = (input: string) => input.replace(/\D/g, "");

const newCode = (rand: RandomInt) => String(rand(10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");

function sameCode(input: string, code: string): boolean {
  const a = Buffer.from(input);
  const b = Buffer.from(code);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function startPairing(
  now: number,
  rand: RandomInt,
  carry: PairingCarry = { failures: [] },
): PairingState {
  return {
    code: newCode(rand),
    expiresAt: now + CODE_TTL_MS,
    wrongForCode: 0,
    failures: carry.failures,
    ...(carry.lockedUntil !== undefined && { lockedUntil: carry.lockedUntil }),
  };
}

// The previous code stays good for a few seconds only after a timed rotation, never after wrong tries.
function rotate(state: PairingState, now: number, rand: RandomInt, timed: boolean): PairingState {
  const { previous: _previous, previousUntil: _until, ...rest } = state;
  const previousUntil = state.expiresAt + PREVIOUS_GRACE_MS;
  return {
    ...rest,
    code: newCode(rand),
    expiresAt: now + CODE_TTL_MS,
    wrongForCode: 0,
    ...(timed && now < previousUntil && { previous: state.code, previousUntil }),
  };
}

export function rotateIfDue(state: PairingState, now: number, rand: RandomInt): PairingState {
  if (now >= state.expiresAt) return rotate(state, now, rand, true);
  if (state.previousUntil !== undefined && now >= state.previousUntil) {
    const { previous: _previous, previousUntil: _until, ...rest } = state;
    return rest;
  }
  return state;
}

export const isLocked = (state: PairingCarry, now: number) =>
  state.lockedUntil !== undefined && now < state.lockedUntil;

export function checkCode(
  state: PairingState,
  input: string,
  now: number,
  rand: RandomInt,
): CheckResult {
  const current = rotateIfDue(state, now, rand);
  const failures = current.failures.filter((at) => now - at < FAILURE_WINDOW_MS);
  if (isLocked(current, now))
    return { ok: false, state: { ...current, failures }, error: "locked" };
  const { lockedUntil: _lockedUntil, ...open } = current;
  const next: PairingState = { ...open, failures };
  const code = normalizeCode(input);
  if (sameCode(code, next.code) || (next.previous && sameCode(code, next.previous))) {
    return { ok: true, state: rotate(next, now, rand, false) };
  }
  if (failures.length + 1 >= FAILURE_LIMIT) {
    const locked = { ...next, failures: [], lockedUntil: now + LOCK_MS };
    return { ok: false, state: rotate(locked, now, rand, false), error: "locked" };
  }
  const wrong = { ...next, failures: [...failures, now], wrongForCode: next.wrongForCode + 1 };
  return {
    ok: false,
    state: wrong.wrongForCode >= WRONG_PER_CODE ? rotate(wrong, now, rand, false) : wrong,
    error: "wrong",
  };
}
