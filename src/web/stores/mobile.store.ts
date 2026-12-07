import { create } from "zustand";
import type { MobileFilter } from "@/lib/mobile-home";

const WORKSPACE_KEY = "nex-mobile-workspace";

function readWorkspace(): string | null {
  try {
    return localStorage.getItem(WORKSPACE_KEY);
  } catch {
    return null;
  }
}

function writeWorkspace(id: string | null) {
  try {
    if (id) localStorage.setItem(WORKSPACE_KEY, id);
    else localStorage.removeItem(WORKSPACE_KEY);
  } catch {
    // Private browsing can refuse storage; the choice then lasts until reload.
  }
}

interface MobileStore {
  workspaceId: string | null;
  filter: MobileFilter;
  query: string;
  setWorkspace: (id: string | null) => void;
  setFilter: (filter: MobileFilter) => void;
  setQuery: (query: string) => void;
}

export const useMobileStore = create<MobileStore>((set) => ({
  workspaceId: readWorkspace(),
  filter: "all",
  query: "",
  setWorkspace: (workspaceId) => {
    writeWorkspace(workspaceId);
    set({ workspaceId });
  },
  setFilter: (filter) => set({ filter }),
  setQuery: (query) => set({ query }),
}));
