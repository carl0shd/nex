import { create } from "zustand";
import type { MemoryRef, MemorySetupState, MemoryStatus } from "@native/memory/types";

interface MemoryStore {
  status: MemoryStatus | null;
  sheet: MemoryRef | null;
  setup: MemorySetupState | null;
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  setStatus: (status: MemoryStatus) => void;
  openSheet: (ref: MemoryRef) => void;
  closeSheet: () => void;
}

let unsubscribe: (() => void) | null = null;

export const useMemoryStore = create<MemoryStore>((set) => {
  const read = async () => {
    try {
      set({ status: await window.api.getMemoryStatus() });
    } catch {
      set({ status: null });
    }
  };
  return {
    status: null,
    sheet: null,
    setup: null,
    load: async () => {
      await read();
      unsubscribe?.();
      const offChanged = window.api.onMemoryChanged(() => void read());
      const offSetup = window.api.onMemorySetup((setup) => {
        set({ setup: setup.step === "done" ? null : setup });
        if (setup.step === "done" || setup.step === "failed") void read();
      });
      unsubscribe = () => {
        offChanged();
        offSetup();
      };
    },
    refresh: read,
    setStatus: (status) => set({ status }),
    openSheet: (ref) => set({ sheet: ref }),
    closeSheet: () => set({ sheet: null }),
  };
});

export const memoryReady = (status: MemoryStatus | null) => status?.state === "ready";
