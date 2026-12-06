import { create } from "zustand";

export type CommandPaletteMode = "all" | "memory";

interface CommandPaletteStore {
  open: boolean;
  mode: CommandPaletteMode;
  query: string;
  show: () => void;
  showMemory: (query?: string) => void;
  showAll: (query?: string) => void;
  hide: () => void;
  toggle: () => void;
}

export const useCommandPaletteStore = create<CommandPaletteStore>((set) => ({
  open: false,
  mode: "all",
  query: "",
  show: () => set({ open: true, mode: "all", query: "" }),
  showMemory: (query = "") => set({ open: true, mode: "memory", query }),
  showAll: (query = "") => set({ open: true, mode: "all", query }),
  hide: () => set({ open: false }),
  toggle: () => set((state) => ({ open: !state.open, mode: "all", query: "" })),
}));
