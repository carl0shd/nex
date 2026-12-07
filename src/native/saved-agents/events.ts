import type { AgentDraft } from "@native/db/types";
import { broadcast } from "@native/ipc/broadcast";
import { IPC } from "@native/ipc/channels";

export const publishSchedules = () => broadcast(IPC.SCHEDULES_CHANGED);

export const publishAgentDraft = (draft: AgentDraft) => broadcast(IPC.SAVED_AGENT_DRAFT, draft);
