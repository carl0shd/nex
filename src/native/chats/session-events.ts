import { BrowserWindow } from "electron";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { BranchStep, SessionMove } from "@native/db/types";
import type { SessionChange } from "@native/chats/types";
import { IPC } from "@native/ipc/channels";

function send(channel: string, payload: unknown) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

const broadcast = (change: SessionChange) => send(IPC.SESSION_CHANGED, change);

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

export function publishBranchProgress(sessionId: string, step: BranchStep | null): void {
  send(IPC.SESSION_BRANCH_PROGRESS, { sessionId, step });
}

export function publishSessionMoved(move: SessionMove): void {
  send(IPC.SESSION_MOVED, move);
}
