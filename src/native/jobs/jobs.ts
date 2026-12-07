import { onAttentionChange } from "@native/agents/attention";
import {
  finished,
  holding,
  idleKey,
  pick,
  request,
  retier,
  started,
  type JobKind,
  type JobTier,
  type KeyState,
} from "@native/jobs/job-plan";
import { withinJob } from "@native/jobs/qos";

export type { JobKind, JobTier } from "@native/jobs/job-plan";

export interface JobSpec<T> {
  key: string;
  kind: JobKind;
  tier: () => JobTier;
  run: () => Promise<T>;
  tooLarge?: (value: T) => boolean;
  askAgain?: () => void;
}

interface Waiter {
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

interface Entry {
  state: KeyState;
  spec: JobSpec<unknown> | null;
  waiters: Waiter[];
  held: { value: unknown } | null;
  askAgain: (() => void) | null;
  askAgainTimer: NodeJS.Timeout | null;
}

const IDLE_KEPT_MS = 60_000;
const STRUCK_KEPT_MS = 10 * 60_000;
const entries = new Map<string, Entry>();
let timer: NodeJS.Timeout | null = null;
let listening = false;

function tierOf(spec: JobSpec<unknown>): JobTier {
  try {
    return spec.tier();
  } catch {
    return "background";
  }
}

function entryFor(key: string): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = {
      state: idleKey(),
      spec: null,
      waiters: [],
      held: null,
      askAgain: null,
      askAgainTimer: null,
    };
    entries.set(key, entry);
  }
  return entry;
}

function forgetIfIdle(key: string, entry: Entry, now: number): boolean {
  const { state } = entry;
  if (state.running || state.pending || now < state.notBefore) return false;
  const keptMs = state.strikes > 0 || state.trips > 0 ? STRUCK_KEPT_MS : IDLE_KEPT_MS;
  if (state.lastStartAt !== null && now - state.lastStartAt < keptMs) return false;
  return entries.delete(key);
}

// Whoever got the held answer is told once the hold ends, so a change made meanwhile still shows.
function askAgainAfterHold(entry: Entry, askAgain: (() => void) | undefined, now: number) {
  if (!askAgain) return;
  entry.askAgain = askAgain;
  if (entry.askAgainTimer) return;
  entry.askAgainTimer = setTimeout(
    () => {
      const ask = entry.askAgain;
      entry.askAgain = null;
      entry.askAgainTimer = null;
      ask?.();
    },
    Math.max(0, entry.state.notBefore - now),
  );
  entry.askAgainTimer.unref?.();
}

// A tripped breaker answers the requests made during that run too, instead of holding them.
function takeFollowUp(entry: Entry): Waiter[] {
  const waiters = entry.waiters;
  entry.spec = null;
  entry.waiters = [];
  entry.state = { ...entry.state, pending: null };
  return waiters;
}

function launch(entry: Entry, now: number) {
  const spec = entry.spec as JobSpec<unknown>;
  const waiters = entry.waiters;
  entry.spec = null;
  entry.waiters = [];
  entry.state = started(entry.state, now);
  const startedAt = Date.now();
  const settle = (failed: boolean, tooLarge: boolean) => {
    const end = Date.now();
    entry.state = finished(entry.state, { durationMs: end - startedAt, failed, tooLarge }, end);
    pump();
  };
  void withinJob(entry.state.running ?? "background", async () => spec.run()).then(
    (value) => {
      const tooLarge = spec.tooLarge?.(value) ?? false;
      entry.held = tooLarge ? { value } : null;
      const followUp = tooLarge ? entry.spec : null;
      const answered = tooLarge ? [...waiters, ...takeFollowUp(entry)] : waiters;
      for (const waiter of answered) waiter.resolve(value);
      settle(false, tooLarge);
      if (followUp) askAgainAfterHold(entry, followUp.askAgain, Date.now());
    },
    (error: unknown) => {
      for (const waiter of waiters) waiter.reject(error);
      settle(true, false);
    },
  );
}

function pump(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const now = Date.now();
  const states = new Map<string, KeyState>();
  for (const [key, entry] of entries) {
    if (entry.spec) entry.state = retier(entry.state, tierOf(entry.spec));
    else if (forgetIfIdle(key, entry, now)) continue;
    states.set(key, entry.state);
  }
  const { start, wakeAt } = pick(states, now);
  for (const key of start) launch(entries.get(key) as Entry, now);
  if (wakeAt !== null) {
    timer = setTimeout(pump, Math.max(0, wakeAt - now));
    timer.unref?.();
  }
}

// One run per key at a time: a request made while one runs gets the single run queued after it,
// so nobody gets a result computed before the change that made them ask.
export function runJob<T>(spec: JobSpec<T>): Promise<T> {
  if (!listening) {
    listening = true;
    onAttentionChange(pump);
  }
  const now = Date.now();
  const entry = entryFor(spec.key);
  if (entry.held && holding(entry.state, now)) {
    askAgainAfterHold(entry, spec.askAgain, now);
    return Promise.resolve(entry.held.value as T);
  }
  return new Promise<T>((resolve, reject) => {
    entry.spec = spec as JobSpec<unknown>;
    entry.waiters.push({ resolve: resolve as (value: unknown) => void, reject });
    entry.state = request(entry.state, {
      tier: tierOf(spec as JobSpec<unknown>),
      kind: spec.kind,
      at: now,
    });
    pump();
  });
}
