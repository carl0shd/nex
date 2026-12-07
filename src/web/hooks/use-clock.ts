import { useCallback, useState, useSyncExternalStore } from "react";

interface Ticker {
  interval: number;
  now: number;
  timer: ReturnType<typeof setInterval> | null;
  listeners: Set<() => void>;
}

const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const tickers = new Map<number, Ticker>();
let watchingVisibility = false;

function tickerFor(interval: number): Ticker {
  let ticker = tickers.get(interval);
  if (!ticker) {
    ticker = { interval, now: Date.now(), timer: null, listeners: new Set() };
    tickers.set(interval, ticker);
  }
  return ticker;
}

function tick(ticker: Ticker) {
  ticker.now = Date.now();
  for (const listener of ticker.listeners) listener();
}

function run(ticker: Ticker) {
  if (ticker.timer || ticker.listeners.size === 0 || document.hidden) return;
  ticker.timer = setInterval(() => tick(ticker), ticker.interval);
}

function halt(ticker: Ticker) {
  if (ticker.timer) clearInterval(ticker.timer);
  ticker.timer = null;
}

function watchVisibility() {
  if (watchingVisibility) return;
  watchingVisibility = true;
  document.addEventListener("visibilitychange", () => {
    for (const ticker of tickers.values()) {
      if (document.hidden) {
        halt(ticker);
      } else if (ticker.listeners.size > 0) {
        tick(ticker);
        run(ticker);
      }
    }
  });
}

function subscribeTo(interval: number, listener: () => void): () => void {
  watchVisibility();
  const ticker = tickerFor(interval);
  if (ticker.listeners.size === 0) ticker.now = Date.now();
  ticker.listeners.add(listener);
  run(ticker);
  return () => {
    ticker.listeners.delete(listener);
    if (ticker.listeners.size === 0) halt(ticker);
  };
}

const noSubscription = () => () => {};

export function useClock(interval: number | null): number {
  const [mountedAt] = useState(Date.now);
  const subscribe = useCallback(
    (listener: () => void) =>
      interval === null ? noSubscription() : subscribeTo(interval, listener),
    [interval],
  );
  const now = useSyncExternalStore(subscribe, () =>
    interval === null ? mountedAt : tickerFor(interval).now,
  );
  return Math.max(now, mountedAt);
}

export function usePassed(deadline: number | null): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (deadline === null) return () => {};
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waitFor = (left: number) => {
        timer = setTimeout(
          () => {
            const rest = deadline - Date.now();
            if (rest > 0) waitFor(rest);
            else notify();
          },
          Math.min(MAX_TIMEOUT_MS, left),
        );
      };
      const left = deadline - Date.now();
      if (left > 0) waitFor(left);
      return () => clearTimeout(timer);
    },
    [deadline],
  );
  return useSyncExternalStore(subscribe, () => deadline !== null && Date.now() >= deadline);
}
