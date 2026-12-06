import { create } from "zustand";

export type NewTaskMode = "task" | "chat";

interface NewTaskStore {
  open: boolean;
  projectId: string | null;
  mode: NewTaskMode;
  savedAgentId: string | null;
  show: (projectId?: string, options?: { mode?: NewTaskMode; savedAgentId?: string }) => void;
  hide: () => void;
}

export const useNewTaskStore = create<NewTaskStore>((set) => ({
  open: false,
  projectId: null,
  mode: "task",
  savedAgentId: null,
  show: (projectId, options) =>
    set({
      open: true,
      projectId: projectId ?? null,
      mode: options?.mode ?? "task",
      savedAgentId: options?.savedAgentId ?? null,
    }),
  hide: () => set({ open: false, projectId: null, mode: "task", savedAgentId: null }),
}));
