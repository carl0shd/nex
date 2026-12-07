import { useEffect, useState } from "react";
import type { TranscriptCursor } from "@native/agents/transcript";

const loaded = new Map<string, { entries: unknown[]; cursor: TranscriptCursor | null }>();

export function useTranscript(terminalId: string | undefined, paused = false): unknown[] {
  const [entries, setEntries] = useState<unknown[]>(
    () => (terminalId && loaded.get(terminalId)?.entries) || [],
  );

  useEffect(() => {
    if (!terminalId) return;
    if (paused && loaded.has(terminalId)) return;
    let cancelled = false;
    let loading = false;
    let again = false;

    const load = async () => {
      if (loading) {
        again = true;
        return;
      }
      loading = true;
      try {
        const from = loaded.get(terminalId)?.cursor ?? null;
        const chunk = await window.api.readTranscript(terminalId, from);
        if (cancelled) return;
        if ((loaded.get(terminalId)?.cursor ?? null) !== from) {
          again = true;
          return;
        }
        const cursor = chunk.path ? { path: chunk.path, offset: chunk.offset } : null;
        const previous = loaded.get(terminalId)?.entries ?? [];
        const next = chunk.reset
          ? chunk.entries
          : chunk.entries.length
            ? [...previous, ...chunk.entries]
            : previous;
        loaded.set(terminalId, { entries: next, cursor });
        setEntries(next);
      } finally {
        loading = false;
        if (again && !cancelled) {
          again = false;
          void load();
        }
      }
    };

    void load();
    if (paused) {
      return () => {
        cancelled = true;
      };
    }
    const unwatch = window.api.watchTranscript(terminalId, () => void load());
    return () => {
      cancelled = true;
      unwatch();
    };
  }, [terminalId, paused]);

  return entries;
}
