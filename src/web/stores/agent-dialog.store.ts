import { create } from "zustand";
import type { AgentDraft } from "@native/db/types";

interface AgentDialogStore {
  open: boolean;
  agentId: string | null;
  draft: AgentDraft | null;
  sourceSessionId: string | null;
  show: (draft?: AgentDraft) => void;
  edit: (agentId: string) => void;
  fromChat: (sessionId: string) => void;
  hide: () => void;
}

const CLOSED = { open: false, agentId: null, draft: null, sourceSessionId: null };

export const useAgentDialogStore = create<AgentDialogStore>((set) => ({
  ...CLOSED,
  show: (draft) => set({ ...CLOSED, open: true, draft: draft ?? null }),
  edit: (agentId) => set({ ...CLOSED, open: true, agentId }),
  fromChat: (sessionId) => set({ ...CLOSED, open: true, sourceSessionId: sessionId }),
  hide: () => set(CLOSED),
}));
