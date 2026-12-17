import { create } from "zustand";
import type { EnvironmentStatus, TaskEnvState } from "@native/environments/types";
import type { EnvAction } from "@/lib/environments";

interface EnvironmentsStore {
  status: EnvironmentStatus | null;
  action: EnvAction | null;
  tasks: Record<string, TaskEnvState>;
  load: () => void;
  loadTasks: () => void;
  startTask: (sessionId: string) => Promise<boolean>;
  pauseTask: (sessionId: string) => void;
  restartTask: (sessionId: string, service?: string) => void;
  refresh: () => Promise<void>;
  openDockerApp: () => Promise<void>;
  repairAddresses: () => Promise<void>;
  removeOldMachine: () => Promise<void>;
}

let listeningTasks = false;

export const useEnvironmentsStore = create<EnvironmentsStore>((set, get) => {
  const during = async (action: EnvAction, task: () => Promise<unknown>) => {
    set({ action });
    try {
      await task();
    } finally {
      set({ action: null });
      await get().refresh();
    }
  };

  const putTask = (env: TaskEnvState | null) => {
    if (!env) return;
    set((state) => {
      const { [env.sessionId]: _previous, ...rest } = state.tasks;
      const gone = env.status === "none" && env.services.length === 0 && env.steps.length === 0;
      return { tasks: gone ? rest : { ...rest, [env.sessionId]: env } };
    });
  };

  return {
    status: null,
    action: null,
    tasks: {},

    loadTasks: () => {
      if (listeningTasks) return;
      listeningTasks = true;
      window.api.onTaskEnvironment(putTask);
      void window.api.getTaskEnvironments().then((all) => all.forEach(putTask));
    },

    startTask: async (sessionId) => {
      const env = await window.api.startTaskEnvironment(sessionId);
      return env !== null;
    },

    pauseTask: (sessionId) => {
      void window.api.pauseTaskEnvironment(sessionId);
    },

    restartTask: (sessionId, service) => {
      void window.api.restartTaskEnvironment(sessionId, service);
    },

    load: () => {
      void get().refresh();
    },

    refresh: async () => {
      set({ status: await window.api.getEnvironmentStatus() });
    },

    openDockerApp: () => during("opening", () => window.api.openDockerApp()),
    repairAddresses: () => during("repairing", () => window.api.repairEnvironmentAddresses()),
    removeOldMachine: () => during("removing", () => window.api.removeOldEnvironmentMachine()),
  };
});
