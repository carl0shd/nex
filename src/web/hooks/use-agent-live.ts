import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { EMPTY_LIVE, applyLiveEvent, type LiveState } from "@/lib/agent-live";
import { attentionOf, isLive, useAttentionStore } from "@/stores/attention.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const FRAME_FALLBACK_MS = 100;
const BACKGROUND_MS = 1000;

const folded = new Map<string, LiveState>();
const published = new Map<string, LiveState>();
const listeners = new Map<string, Set<() => void>>();
const lastPublished = new Map<string, number>();
const dirty = new Set<string>();
let frame = 0;
let fallback: ReturnType<typeof setTimeout> | null = null;
let slow: ReturnType<typeof setTimeout> | null = null;
let listening = false;

const isSessionLive = (sessionId: string) => isLive(attentionOf(sessionId));

function publish(sessionId: string) {
  dirty.delete(sessionId);
  lastPublished.set(sessionId, performance.now());
  const next = folded.get(sessionId);
  if (!next || published.get(sessionId) === next) return;
  published.set(sessionId, next);
  for (const listener of listeners.get(sessionId) ?? []) listener();
}

function flush() {
  cancelAnimationFrame(frame);
  frame = 0;
  if (fallback) clearTimeout(fallback);
  fallback = null;
  if (slow) clearTimeout(slow);
  slow = null;
  const now = performance.now();
  let wait = Infinity;
  for (const sessionId of [...dirty]) {
    if (!listeners.has(sessionId)) continue;
    const since = now - (lastPublished.get(sessionId) ?? -Infinity);
    if (since >= BACKGROUND_MS || isSessionLive(sessionId)) publish(sessionId);
    else wait = Math.min(wait, BACKGROUND_MS - since);
  }
  if (wait !== Infinity) slow = setTimeout(flush, wait);
}

function flushNextFrame() {
  if (!frame) frame = requestAnimationFrame(flush);
  fallback ??= setTimeout(flush, FRAME_FALLBACK_MS);
}

function flushLater() {
  if (!frame && !fallback) slow ??= setTimeout(flush, 0);
}

function promote() {
  for (const sessionId of [...dirty]) {
    if (isSessionLive(sessionId)) publish(sessionId);
  }
}

function listen() {
  if (listening) return;
  listening = true;
  window.api.onAgentEvent(({ sessionId, event }) => {
    const current = folded.get(sessionId) ?? EMPTY_LIVE;
    const next = applyLiveEvent(current, event);
    if (next === current) return;
    folded.set(sessionId, next);
    dirty.add(sessionId);
    if (!listeners.has(sessionId)) publish(sessionId);
    else if (!isSessionLive(sessionId)) flushLater();
    else if (event.type === "stream_event") flushNextFrame();
    else publish(sessionId);
  });
  useAttentionStore.subscribe(() => {
    if (dirty.size > 0) promote();
  });
  useWorkspaceStore.subscribe((state, previous) => {
    if (dirty.size > 0 && state.focusedTaskId !== previous.focusedTaskId) promote();
  });
}

export function clearAgentExit(sessionId: string): void {
  const current = folded.get(sessionId);
  if (!current?.exit) return;
  folded.set(sessionId, { ...current, exit: null });
  publish(sessionId);
}

function subscribeLive(sessionId: string, listener: () => void): () => void {
  listen();
  let own = listeners.get(sessionId);
  if (!own) {
    own = new Set();
    listeners.set(sessionId, own);
  }
  own.add(listener);
  if (dirty.has(sessionId)) publish(sessionId);
  return () => {
    own.delete(listener);
    if (own.size === 0) listeners.delete(sessionId);
  };
}

const latest = (sessionId: string) => published.get(sessionId) ?? EMPTY_LIVE;

function listenOnly(): () => void {
  listen();
  return () => {};
}

export function useAgentLive(sessionId: string): LiveState {
  const subscribe = useCallback(
    (listener: () => void) => subscribeLive(sessionId, listener),
    [sessionId],
  );
  return useSyncExternalStore(subscribe, () => latest(sessionId));
}

export function useAgentLiveSelect<T>(
  sessionId: string,
  select: (state: LiveState) => T,
  paused = false,
): T {
  const held = useRef<{ sessionId: string; state: LiveState } | null>(null);
  const subscribe = useCallback(
    (listener: () => void) => (paused ? listenOnly() : subscribeLive(sessionId, listener)),
    [sessionId, paused],
  );
  const read = () => {
    const hold = held.current;
    return paused && hold?.sessionId === sessionId ? hold.state : latest(sessionId);
  };
  const value = useSyncExternalStore(subscribe, () => select(read()));
  useLayoutEffect(() => {
    if (!paused || held.current?.sessionId !== sessionId) {
      held.current = { sessionId, state: latest(sessionId) };
    }
  });
  return value;
}
