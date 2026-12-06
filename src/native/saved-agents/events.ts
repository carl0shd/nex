import { BrowserWindow } from "electron";
import type { AgentDraft } from "@native/db/types";
import { IPC } from "@native/ipc/channels";

function broadcast(channel: string, payload?: unknown) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

export const publishSchedules = () => broadcast(IPC.SCHEDULES_CHANGED);

export const publishAgentDraft = (draft: AgentDraft) => broadcast(IPC.SAVED_AGENT_DRAFT, draft);
