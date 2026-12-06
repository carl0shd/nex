import { create } from "zustand";
import type { AgentDraft } from "@native/db/types";
import type { NewTaskMode } from "@/stores/new-task.store";

interface AgentDialogStore {
  open: boolean;
  agentId: string | null;
  draft: AgentDraft | null;
  sourceSessionId: string | null;
  backTo: NewTaskMode | null;
  show: (draft?: AgentDraft, options?: { backTo?: NewTaskMode }) => void;
  edit: (agentId: string) => void;
  fromChat: (sessionId: string) => void;
  hide: () => void;
}

const CLOSED = { open: false, agentId: null, draft: null, sourceSessionId: null, backTo: null };

export const useAgentDialogStore = create<AgentDialogStore>((set) => ({
  ...CLOSED,
  show: (draft, options) =>
    set({ ...CLOSED, open: true, draft: draft ?? null, backTo: options?.backTo ?? null }),
  edit: (agentId) => set({ ...CLOSED, open: true, agentId }),
  fromChat: (sessionId) => set({ ...CLOSED, open: true, sourceSessionId: sessionId }),
  hide: () => set(CLOSED),
}));
