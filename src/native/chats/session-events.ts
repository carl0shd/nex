import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { SessionChange } from "@native/chats/types";
import { broadcast } from "@native/ipc/broadcast";
import { IPC } from "@native/ipc/channels";

const publish = (change: SessionChange) => broadcast(IPC.SESSION_CHANGED, change);

export function publishSession(sessionId: string): void {
  const session = sessionRepo.getById(sessionId);
  if (!session || session.archived) {
    publishSessionRemoved(sessionId);
    return;
  }
  publish({ type: "upsert", session, terminals: terminalRepo.getBySession(sessionId) });
}

export function publishSessionRemoved(sessionId: string): void {
  publish({ type: "remove", id: sessionId });
}
