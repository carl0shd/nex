import { createContext, use, useCallback, useState, useSyncExternalStore } from "react";

export const RowMemory = createContext<Map<string, unknown> | null>(null);
export const RowId = createContext("");

const memoryKey = (rowId: string, slot: string) => `${rowId}:${slot}`;

export function rememberRowState<T>(
  memory: Map<string, unknown>,
  rowId: string,
  slot: string,
  value: T,
) {
  memory.set(memoryKey(rowId, slot), value);
}

export function useRowState<T>(slot: string, initial: T): [T, (next: T) => void] {
  const memory = use(RowMemory);
  const key = memoryKey(use(RowId), slot);
  const [value, setValue] = useState<T>(() =>
    memory?.has(key) ? (memory.get(key) as T) : initial,
  );
  const set = useCallback(
    (next: T) => {
      memory?.set(key, next);
      setValue(next);
    },
    [memory, key],
  );
  return [value, set];
}

export interface HoverStore {
  get: () => string | null;
  set: (key: string | null) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createHoverStore(): HoverStore {
  let hovered: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => hovered,
    set: (key) => {
      if (key === hovered) return;
      hovered = key;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const HoveredResponse = createContext<HoverStore | null>(null);

const noSubscription = () => () => {};

export function useResponseHovered(key: string): boolean {
  const store = use(HoveredResponse);
  return useSyncExternalStore(store?.subscribe ?? noSubscription, () => store?.get() === key);
}

export function responseKeyAt(target: EventTarget | null): string | null {
  return target instanceof Element
    ? (target.closest("[data-response]")?.getAttribute("data-response") ?? null)
    : null;
}
