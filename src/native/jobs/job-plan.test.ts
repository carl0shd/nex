import { describe, expect, it } from "vite-plus/test";
import {
  JOB_POLICY,
  finished,
  holding,
  idleKey,
  pick,
  readyAt,
  request,
  retier,
  started,
  type JobKind,
  type JobTier,
  type KeyState,
} from "@native/jobs/job-plan";

const NOW = 1_000_000;

const pendingKey = (tier: JobTier, kind: JobKind = "awaited", at = NOW): KeyState =>
  request(idleKey(), { tier, kind, at });

const runningKey = (tier: JobTier): KeyState => started(pendingKey(tier), NOW);

const states = (entries: Record<string, KeyState>) => new Map(Object.entries(entries));

describe("job requests", () => {
  it("keeps one pending request per key, with the newest tier and the most demanding kind", () => {
    const first = pendingKey("background", "refresh", NOW);
    const merged = request(first, { tier: "visible", kind: "awaited", at: NOW + 50 });
    expect(merged.pending).toEqual({ tier: "visible", kind: "awaited", at: NOW });
  });

  it("queues a single follow-up behind a running job", () => {
    const running = runningKey("visible");
    const followUp = request(running, { tier: "visible", kind: "awaited", at: NOW + 10 });
    expect(followUp.running).toBe("visible");
    expect(pick(states({ diff: followUp }), NOW + 10).start).toEqual([]);
  });

  it("follows attention while waiting", () => {
    expect(retier(pendingKey("background"), "focused").pending?.tier).toBe("focused");
  });
});

describe("picking jobs", () => {
  it("starts viewed work first and never more than the live slots", () => {
    const picked = pick(
      states({
        a: pendingKey("visible", "awaited", NOW - 30),
        b: pendingKey("visible", "awaited", NOW - 20),
        c: pendingKey("visible", "awaited", NOW - 10),
        d: pendingKey("focused", "awaited", NOW),
      }),
      NOW,
    );
    expect(picked.start).toEqual(["d", "a"]);
  });

  it("gives focused work its own slots while visible work fills the live ones", () => {
    const picked = pick(
      states({
        a: runningKey("visible"),
        b: runningKey("visible"),
        c: pendingKey("focused"),
        d: pendingKey("visible"),
      }),
      NOW,
    );
    expect(picked.start).toEqual(["c"]);
  });

  it("runs background work one at a time, beside viewed work", () => {
    const picked = pick(
      states({
        env: pendingKey("background", "upkeep", NOW - 10),
        usage: pendingKey("background", "refresh", NOW - 20),
        diff: pendingKey("visible"),
      }),
      NOW,
    );
    expect(picked.start).toEqual(["diff", "env"]);
    const busy = pick(states({ env: runningKey("hidden"), usage: pendingKey("background") }), NOW);
    expect(busy.start).toEqual([]);
  });

  it("repeats background work at most once per interval, but never holds awaited work", () => {
    const ran = { ...pendingKey("background", "refresh"), lastStartAt: NOW - 1_000 };
    expect(readyAt(ran)).toBe(NOW - 1_000 + JOB_POLICY.backgroundEveryMs);
    const picked = pick(states({ usage: ran }), NOW);
    expect(picked).toEqual({ start: [], wakeAt: NOW - 1_000 + JOB_POLICY.backgroundEveryMs });
    const awaited = { ...pendingKey("background", "awaited"), lastStartAt: NOW - 1_000 };
    expect(pick(states({ totals: awaited }), NOW).start).toEqual(["totals"]);
    const viewed = { ...pendingKey("visible", "refresh"), lastStartAt: NOW - 1_000 };
    expect(pick(states({ totals: viewed }), NOW).start).toEqual(["totals"]);
  });

  it("stretches the interval while the window is hidden", () => {
    const ran = { ...pendingKey("hidden", "upkeep"), lastStartAt: NOW - 20_000 };
    expect(readyAt(ran)).toBe(NOW - 20_000 + JOB_POLICY.hiddenEveryMs);
  });

  it("pauses refreshes while the window is hidden and keeps upkeep and awaited work going", () => {
    const picked = pick(
      states({
        usage: pendingKey("hidden", "refresh"),
        env: pendingKey("hidden", "upkeep"),
      }),
      NOW,
    );
    expect(picked).toEqual({ start: ["env"], wakeAt: null });
    expect(pick(states({ totals: pendingKey("hidden", "awaited") }), NOW).start).toEqual([
      "totals",
    ]);
  });

  it("waits out a backoff and wakes when it ends", () => {
    const backingOff = { ...pendingKey("focused"), notBefore: NOW + 4_000 };
    expect(pick(states({ diff: backingOff }), NOW)).toEqual({ start: [], wakeAt: NOW + 4_000 });
  });
});

describe("finishing jobs", () => {
  it("backs off exponentially while a key is slow or failing, and resets once it is fast", () => {
    const slow = { durationMs: JOB_POLICY.slowMs + 1, failed: false, tooLarge: false };
    let state = finished(runningKey("visible"), slow, NOW);
    expect(state.notBefore).toBe(NOW + JOB_POLICY.backoffBaseMs);
    state = finished(started(state, NOW), { ...slow, durationMs: 10, failed: true }, NOW);
    expect(state.notBefore).toBe(NOW + JOB_POLICY.backoffBaseMs * 2);
    for (let run = 0; run < 10; run++) state = finished(started(state, NOW), slow, NOW);
    expect(state.notBefore).toBe(NOW + JOB_POLICY.backoffMaxMs);
    state = finished(started(state, NOW), { durationMs: 10, failed: false, tooLarge: false }, NOW);
    expect(state).toMatchObject({ strikes: 0, notBefore: 0, running: null });
  });

  it("trips the breaker on a result too large to count, holding it longer each time", () => {
    const tooLarge = { durationMs: 10, failed: false, tooLarge: true };
    let state = finished(runningKey("visible"), tooLarge, NOW);
    expect(holding(state, NOW + 1)).toBe(true);
    expect(state.notBefore).toBe(NOW + JOB_POLICY.tripBaseMs);
    state = finished(started(state, NOW), tooLarge, NOW);
    expect(state.notBefore).toBe(NOW + JOB_POLICY.tripBaseMs * 2);
    expect(holding(state, state.notBefore)).toBe(false);
    for (let run = 0; run < 10; run++) state = finished(started(state, NOW), tooLarge, NOW);
    expect(state.notBefore).toBe(NOW + JOB_POLICY.tripMaxMs);
    state = finished(started(state, NOW), { ...tooLarge, tooLarge: false }, NOW);
    expect(holding(state, NOW)).toBe(false);
  });
});
