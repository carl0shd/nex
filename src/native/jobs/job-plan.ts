export type JobTier = "focused" | "visible" | "background" | "hidden";

export type JobKind = "awaited" | "upkeep" | "refresh";

export interface JobRequest {
  tier: JobTier;
  kind: JobKind;
  at: number;
}

export interface KeyState {
  pending: JobRequest | null;
  running: JobTier | null;
  lastStartAt: number | null;
  strikes: number;
  trips: number;
  notBefore: number;
}

export interface JobOutcome {
  durationMs: number;
  failed: boolean;
  tooLarge: boolean;
}

export interface JobPolicy {
  focusedAtOnce: number;
  liveAtOnce: number;
  backgroundAtOnce: number;
  backgroundEveryMs: number;
  hiddenEveryMs: number;
  slowMs: number;
  backoffBaseMs: number;
  backoffMaxMs: number;
  tripBaseMs: number;
  tripMaxMs: number;
}

export const JOB_POLICY: JobPolicy = {
  focusedAtOnce: 2,
  liveAtOnce: 2,
  backgroundAtOnce: 1,
  backgroundEveryMs: 15_000,
  hiddenEveryMs: 30_000,
  slowMs: 5_000,
  backoffBaseMs: 2_000,
  backoffMaxMs: 60_000,
  tripBaseMs: 20_000,
  tripMaxMs: 3 * 60_000,
};

const TIER_RANK: Record<JobTier, number> = { focused: 0, visible: 1, background: 2, hidden: 3 };
const KIND_RANK: Record<JobKind, number> = { awaited: 0, upkeep: 1, refresh: 2 };

export const isLiveTier = (tier: JobTier) => tier === "focused" || tier === "visible";

export const idleKey = (): KeyState => ({
  pending: null,
  running: null,
  lastStartAt: null,
  strikes: 0,
  trips: 0,
  notBefore: 0,
});

export function request(state: KeyState, next: JobRequest): KeyState {
  const pending = state.pending;
  if (!pending) return { ...state, pending: next };
  return {
    ...state,
    pending: {
      tier: next.tier,
      kind: KIND_RANK[pending.kind] < KIND_RANK[next.kind] ? pending.kind : next.kind,
      at: pending.at,
    },
  };
}

export const retier = (state: KeyState, tier: JobTier): KeyState =>
  state.pending && state.pending.tier !== tier
    ? { ...state, pending: { ...state.pending, tier } }
    : state;

export const paused = (pending: JobRequest) =>
  pending.kind === "refresh" && pending.tier === "hidden";

export function readyAt(state: KeyState, policy: JobPolicy = JOB_POLICY): number {
  const pending = state.pending;
  if (!pending) return Infinity;
  const repeats = pending.kind !== "awaited" && !isLiveTier(pending.tier);
  const every = pending.tier === "hidden" ? policy.hiddenEveryMs : policy.backgroundEveryMs;
  const interval = repeats && state.lastStartAt !== null ? state.lastStartAt + every : 0;
  return Math.max(state.notBefore, interval);
}

export const holding = (state: KeyState, now: number) => state.trips > 0 && now < state.notBefore;

export interface Picked {
  start: string[];
  wakeAt: number | null;
}

// Viewed work never waits on background work: each has its own slots, and focused jobs
// get theirs even while visible ones fill the live slots.
export function pick(
  states: ReadonlyMap<string, KeyState>,
  now: number,
  policy: JobPolicy = JOB_POLICY,
): Picked {
  let focused = 0;
  let live = 0;
  let background = 0;
  const waiting: [string, JobRequest][] = [];
  let wakeAt: number | null = null;
  for (const [key, state] of states) {
    if (state.running) {
      if (state.running === "focused") focused++;
      if (isLiveTier(state.running)) live++;
      else background++;
      continue;
    }
    if (!state.pending || paused(state.pending)) continue;
    const at = readyAt(state, policy);
    if (at > now) {
      wakeAt = wakeAt === null ? at : Math.min(wakeAt, at);
      continue;
    }
    waiting.push([key, state.pending]);
  }
  waiting.sort(
    ([, a], [, b]) =>
      TIER_RANK[a.tier] - TIER_RANK[b.tier] || KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.at - b.at,
  );
  const start: string[] = [];
  for (const [key, pending] of waiting) {
    if (pending.tier === "focused" && focused < policy.focusedAtOnce) {
      focused++;
      live++;
    } else if (pending.tier === "visible" && live < policy.liveAtOnce) {
      live++;
    } else if (!isLiveTier(pending.tier) && background < policy.backgroundAtOnce) {
      background++;
    } else continue;
    start.push(key);
  }
  return { start, wakeAt };
}

export const started = (state: KeyState, now: number): KeyState => ({
  ...state,
  running: state.pending?.tier ?? "background",
  pending: null,
  lastStartAt: now,
});

const doubling = (base: number, max: number, times: number) =>
  Math.min(max, base * 2 ** Math.max(0, times - 1));

export function finished(
  state: KeyState,
  outcome: JobOutcome,
  now: number,
  policy: JobPolicy = JOB_POLICY,
): KeyState {
  const base = { ...state, running: null };
  if (outcome.tooLarge) {
    const trips = state.trips + 1;
    return {
      ...base,
      trips,
      notBefore: now + doubling(policy.tripBaseMs, policy.tripMaxMs, trips),
    };
  }
  if (outcome.failed || outcome.durationMs > policy.slowMs) {
    const strikes = state.strikes + 1;
    return {
      ...base,
      trips: 0,
      strikes,
      notBefore: now + doubling(policy.backoffBaseMs, policy.backoffMaxMs, strikes),
    };
  }
  return { ...base, trips: 0, strikes: 0, notBefore: 0 };
}
