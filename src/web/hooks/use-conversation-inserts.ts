import { createElement, useEffect, useMemo, useState } from "react";
import type { MemoryEvent } from "@native/memory/types";
import { MemorySavedRow, MemoryUsedRow } from "@/components/memory/memory-rows";
import type { ConversationInsert } from "@/lib/conversation-inserts";
import { memoryRows, mergeMemoryEvents } from "@/lib/memory-journal";
import { useMemoryStore } from "@/stores/memory.store";

const NO_INSERTS: readonly ConversationInsert[] = [];
const NO_EVENTS: readonly MemoryEvent[] = [];

function useMemoryEvents(sessionId: string): readonly MemoryEvent[] {
  const [loaded, setLoaded] = useState<{ sessionId: string; events: MemoryEvent[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const add = (incoming: readonly MemoryEvent[]) =>
      setLoaded((current) => ({
        sessionId,
        events: mergeMemoryEvents(current?.sessionId === sessionId ? current.events : [], incoming),
      }));
    const off = window.api.onMemoryEvent((event) => {
      if (event.sessionId === sessionId) add([event]);
    });
    void window.api
      .getMemoryEvents(sessionId)
      .then((events) => !cancelled && add(events ?? []))
      .catch(() => {});
    return () => {
      cancelled = true;
      off();
    };
  }, [sessionId]);
  return loaded?.sessionId === sessionId ? loaded.events : NO_EVENTS;
}

export function useConversationInserts(sessionId: string): readonly ConversationInsert[] {
  const events = useMemoryEvents(sessionId);
  const openSheet = useMemoryStore((s) => s.openSheet);
  return useMemo(() => {
    if (events.length === 0) return NO_INSERTS;
    return memoryRows(events).flatMap((row): ConversationInsert[] => {
      if (row.kind === "used") {
        return row.hits.length === 0
          ? []
          : [
              {
                id: row.id,
                at: row.at,
                place: "start",
                node: createElement(MemoryUsedRow, { hits: row.hits, onOpen: openSheet }),
              },
            ];
      }
      return [
        {
          id: row.id,
          at: row.at,
          place: "end",
          node: createElement(MemorySavedRow, { hit: row.hit, onOpen: openSheet }),
        },
      ];
    });
  }, [events, openSheet]);
}
