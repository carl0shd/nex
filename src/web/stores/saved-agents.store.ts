import { create } from "zustand";
import type {
  AgentSchedule,
  AgentScheduleInput,
  CreateSavedAgentInput,
  SavedAgent,
  UpdateSavedAgentInput,
} from "@native/db/types";

interface SavedAgentsStore {
  agents: SavedAgent[];
  schedules: AgentSchedule[];
  loaded: boolean;
  load: () => Promise<void>;
  create: (input: CreateSavedAgentInput) => Promise<SavedAgent>;
  update: (id: string, input: UpdateSavedAgentInput) => Promise<SavedAgent>;
  remove: (id: string) => Promise<void>;
  saveSchedules: (agentId: string, schedules: AgentScheduleInput[]) => Promise<AgentSchedule[]>;
}

let unsubscribe: (() => void)[] = [];

export const useSavedAgentsStore = create<SavedAgentsStore>((set, get) => {
  const readAgents = async () => set({ agents: await window.api.getSavedAgents() });
  const readSchedules = async () => set({ schedules: await window.api.getAgentSchedules() });

  return {
    agents: [],
    schedules: [],
    loaded: false,

    load: async () => {
      const [agents, schedules] = await Promise.all([
        window.api.getSavedAgents(),
        window.api.getAgentSchedules(),
      ]);
      set({ agents, schedules, loaded: true });
      unsubscribe.forEach((stop) => stop());
      unsubscribe = [
        window.api.onSavedAgentsChanged(() => void readAgents()),
        window.api.onSchedulesChanged(() => void readSchedules()),
      ];
    },
    create: async (input) => {
      const agent = await window.api.createSavedAgent(input);
      if (!get().agents.some((item) => item.id === agent.id)) {
        set((state) => ({ agents: [...state.agents, agent] }));
      }
      return agent;
    },
    update: async (id, input) => {
      const agent = await window.api.updateSavedAgent(id, input);
      set((state) => ({ agents: state.agents.map((item) => (item.id === id ? agent : item)) }));
      return agent;
    },
    remove: async (id) => {
      await window.api.deleteSavedAgent(id);
      set((state) => ({
        agents: state.agents.filter((item) => item.id !== id),
        schedules: state.schedules.filter((item) => item.agentId !== id),
      }));
    },
    saveSchedules: async (agentId, schedules) => {
      const saved = await window.api.saveAgentSchedules(agentId, schedules);
      set((state) => ({
        schedules: [...state.schedules.filter((item) => item.agentId !== agentId), ...saved],
      }));
      return saved;
    },
  };
});
