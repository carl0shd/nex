import { useEffect, useState } from "react";
import type { MemoryPage, MemoryRef } from "@native/memory/types";
import { MemorySheet, type MemorySheetContent } from "@/components/memory/memory-sheet";
import { useMemoryChat } from "@/components/memory/use-memory-chat";
import { Overlay } from "@/components/primitives/overlay";
import { useNow } from "@/hooks/use-now";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { changePrompt } from "@/lib/memory-chat";
import { memoryDate, memoryKey, memoryName } from "@/lib/memory-journal";
import { notifyCompact } from "@/lib/notify";
import { relativeTime } from "@/lib/relative-time";
import { useMemoryStore } from "@/stores/memory.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

type Loaded = { key: string; page: MemoryPage | null };

function useMemoryPage(ref: MemoryRef | null): { page: MemoryPage | null; loading: boolean } {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = ref ? memoryKey(ref) : null;
  useEffect(() => {
    if (!ref) return;
    let cancelled = false;
    const read = () =>
      void window.api
        .getMemory(ref)
        .then((page) => !cancelled && setLoaded({ key: memoryKey(ref), page }))
        .catch(() => !cancelled && setLoaded({ key: memoryKey(ref), page: null }));
    read();
    const off = window.api.onMemoryChanged(read);
    return () => {
      cancelled = true;
      off();
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!key || loaded?.key !== key) return { page: null, loading: Boolean(key) };
  return { page: loaded.page, loading: false };
}

function metaLine(page: MemoryPage): string {
  const date = memoryDate(page.updatedAt);
  if (page.savedIn) return [`Saved by Claude in ${page.savedIn}`, date].filter(Boolean).join(" · ");
  return date ? `Updated ${date}` : "";
}

export function AppMemory() {
  const sheet = useMemoryStore((s) => s.sheet);
  const closeSheet = useMemoryStore((s) => s.closeSheet);
  const sessions = useWorkspaceStore((s) => s.sessions);
  const openTask = useWorkspaceStore((s) => s.openTask);
  const startMemoryChat = useMemoryChat();
  const { page, loading } = useMemoryPage(sheet);
  const now = useNow(60_000);
  if (!sheet) return null;

  const content: MemorySheetContent | null = page && {
    source: memoryName(page.source),
    title: page.title,
    meta: metaLine(page),
    body: page.body,
    usedIn: page.usedIn.map((use, index) => {
      const session = sessions.find((item) => item.id === use.sessionId);
      return {
        id: `${use.sessionId ?? "outside"}-${index}`,
        title: use.title,
        kind: session?.kind === "chat" ? "chat" : "task",
        when: relativeTime(Date.parse(use.at), now),
        onOpen: session
          ? () => {
              closeSheet();
              openTask(session.id);
            }
          : undefined,
      };
    }),
  };

  const forget = () => {
    const ref = sheet;
    closeSheet();
    void window.api
      .forgetMemory(ref)
      .then(() => notifyCompact({ tone: "green", title: "Memory forgotten" }))
      .catch((error: unknown) => notifyCompact({ tone: "red", title: ipcErrorMessage(error) }));
  };

  const change = () => {
    if (!page) return;
    closeSheet();
    startMemoryChat({ title: `Change “${page.title}”`, prompt: changePrompt(page), hit: page });
  };

  return (
    <Overlay fullWindow onClose={closeSheet}>
      <MemorySheet
        key={memoryKey(sheet)}
        content={content}
        loading={loading}
        missing={!loading && !page}
        onClose={closeSheet}
        onForget={forget}
        onChange={change}
      />
    </Overlay>
  );
}
