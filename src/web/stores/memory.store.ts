import { create } from "zustand";
import type { MemoryRef, MemoryStatus } from "@native/memory/types";

interface MemoryStore {
  status: MemoryStatus | null;
  sheet: MemoryRef | null;
  load: () => Promise<void>;
  openSheet: (ref: MemoryRef) => void;
  closeSheet: () => void;
}

let unsubscribe: (() => void) | null = null;

export const useMemoryStore = create<MemoryStore>((set) => {
  const read = async () => set({ status: await window.api.getMemoryStatus() });
  return {
    status: null,
    sheet: null,
    load: async () => {
      await read();
      unsubscribe?.();
      unsubscribe = window.api.onMemoryChanged(() => void read());
    },
    openSheet: (ref) => set({ sheet: ref }),
    closeSheet: () => set({ sheet: null }),
  };
});
