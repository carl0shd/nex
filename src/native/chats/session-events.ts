import { BrowserWindow } from "electron";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { SessionChange } from "@native/chats/types";
import { IPC } from "@native/ipc/channels";

function broadcast(change: SessionChange) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(IPC.SESSION_CHANGED, change);
  }
}

export function publishSession(sessionId: string): void {
  const session = sessionRepo.getById(sessionId);
  if (!session || session.archived) {
    publishSessionRemoved(sessionId);
    return;
  }
  broadcast({ type: "upsert", session, terminals: terminalRepo.getBySession(sessionId) });
}

export function publishSessionRemoved(sessionId: string): void {
  broadcast({ type: "remove", id: sessionId });
}
