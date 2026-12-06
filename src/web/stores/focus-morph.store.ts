import { create } from "zustand";

interface FocusMorphStore {
  closing: boolean;
  setClosing: (closing: boolean) => void;
}

export const useFocusMorphStore = create<FocusMorphStore>((set) => ({
  closing: false,
  setClosing: (closing) => set({ closing }),
}));
