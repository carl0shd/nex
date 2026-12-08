import { create } from "zustand";

export type NewTaskPlace = "project" | "none";

interface NewTaskStore {
  open: boolean;
  projectId: string | null;
  place: NewTaskPlace;
  savedAgentId: string | null;
  show: (projectId?: string, options?: { place?: NewTaskPlace; savedAgentId?: string }) => void;
  hide: () => void;
}

export const useNewTaskStore = create<NewTaskStore>((set) => ({
  open: false,
  projectId: null,
  place: "project",
  savedAgentId: null,
  show: (projectId, options) =>
    set({
      open: true,
      projectId: projectId ?? null,
      place: options?.place ?? "project",
      savedAgentId: options?.savedAgentId ?? null,
    }),
  hide: () => set({ open: false, projectId: null, place: "project", savedAgentId: null }),
}));
