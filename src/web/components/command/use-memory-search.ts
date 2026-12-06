import { useEffect, useState } from "react";
import type { MemoryHit } from "@native/memory/types";

const DEBOUNCE_MS = 220;

export interface MemorySearch {
  hits: readonly MemoryHit[];
  searching: boolean;
}

const IDLE: MemorySearch = { hits: [], searching: false };

export function useMemorySearch(query: string, enabled: boolean): MemorySearch {
  const words = query.trim();
  const [result, setResult] = useState<{ words: string; hits: MemoryHit[] } | null>(null);
  useEffect(() => {
    if (!enabled || !words) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void window.api
        .searchMemory(words)
        .then((hits) => !cancelled && setResult({ words, hits: hits ?? [] }))
        .catch(() => !cancelled && setResult({ words, hits: [] }));
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [words, enabled]);
  if (!enabled || !words) return IDLE;
  if (result?.words === words) return { hits: result.hits, searching: false };
  return { hits: result?.hits ?? [], searching: true };
}
