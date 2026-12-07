import { create } from "zustand";
import { attentionFor, sameIds, type Attention } from "@/lib/attention";
import { useWorkspaceStore } from "@/stores/workspace.store";
import type { AttentionReport } from "@native/agents/attention";

export { isLive, type Attention } from "@/lib/attention";

interface AttentionStore {
  visibleIds: ReadonlySet<string>;
  windowVisible: boolean;
  setVisibleIds: (ids: readonly string[]) => void;
  setWindowVisible: (visible: boolean) => void;
}

function documentVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

export const useAttentionStore = create<AttentionStore>((set, get) => ({
  visibleIds: new Set(),
  windowVisible: documentVisible(),
  setVisibleIds: (ids) => {
    if (!sameIds(get().visibleIds, ids)) set({ visibleIds: new Set(ids) });
  },
  setWindowVisible: (visible) => {
    if (get().windowVisible !== visible) set({ windowVisible: visible });
  },
}));

const SYNC_MS = 50;

function attentionReport(): AttentionReport {
  const { visibleIds, windowVisible } = useAttentionStore.getState();
  return {
    focused: useWorkspaceStore.getState().focusedTaskId,
    visible: [...visibleIds].sort(),
    windowVisible,
  };
}

function syncAttentionToMain(): () => void {
  let sent = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  const send = () => {
    timer = null;
    const report = attentionReport();
    const key = JSON.stringify(report);
    if (key === sent) return;
    sent = key;
    window.api.setAttention(report);
  };
  const schedule = () => {
    timer ??= setTimeout(send, SYNC_MS);
  };
  const offAttention = useAttentionStore.subscribe(schedule);
  const offFocus = useWorkspaceStore.subscribe((state, previous) => {
    if (state.focusedTaskId !== previous.focusedTaskId) schedule();
  });
  send();
  return () => {
    if (timer) clearTimeout(timer);
    offAttention();
    offFocus();
  };
}

export function watchWindowVisibility(): () => void {
  const update = () => useAttentionStore.getState().setWindowVisible(documentVisible());
  update();
  document.addEventListener("visibilitychange", update);
  const stopSync = syncAttentionToMain();
  return () => {
    document.removeEventListener("visibilitychange", update);
    stopSync();
  };
}

export function useTaskAttention(sessionId: string): Attention {
  const windowVisible = useAttentionStore((s) => s.windowVisible);
  const visible = useAttentionStore((s) => s.visibleIds.has(sessionId));
  const focused = useWorkspaceStore((s) => s.focusedTaskId === sessionId);
  return attentionFor({ windowVisible, focused, visible });
}

export function attentionOf(sessionId: string): Attention {
  const { windowVisible, visibleIds } = useAttentionStore.getState();
  return attentionFor({
    windowVisible,
    focused: useWorkspaceStore.getState().focusedTaskId === sessionId,
    visible: visibleIds.has(sessionId),
  });
}
