import { rm } from "fs/promises";
import { basename } from "path";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import { closeAgent } from "@native/agents/agent-runner";
import { isInside } from "@native/chats/chat-files-scan";
import { chatsDir } from "@native/chats/paths";
import { publishSessionRemoved } from "@native/chats/session-events";
import { killTerminal, unmarkTerminalFresh } from "@native/pty/manager";

export async function archiveChat(sessionId: string): Promise<void> {
  closeAgent(sessionId);
  for (const terminal of terminalRepo.getBySession(sessionId)) {
    killTerminal(terminal.id);
    unmarkTerminalFresh(terminal.id);
    if (terminal.type === "shell") terminalRepo.remove(terminal.id);
  }
  sessionRepo.archive(sessionId);
  publishSessionRemoved(sessionId);
}

const ownChatFolder = (folder: string, sessionId: string) =>
  basename(folder) === sessionId && isInside(chatsDir(), folder);

export async function deleteChat(sessionId: string): Promise<void> {
  const session = sessionRepo.getById(sessionId);
  if (session?.kind !== "chat") return;
  closeAgent(sessionId);
  for (const terminal of terminalRepo.getBySession(sessionId)) {
    killTerminal(terminal.id);
    unmarkTerminalFresh(terminal.id);
  }
  if (session.worktreePath && ownChatFolder(session.worktreePath, sessionId)) {
    await rm(session.worktreePath, { recursive: true, force: true });
  }
  if (session.notesPath) await rm(session.notesPath, { force: true });
  sessionRepo.remove(sessionId);
  publishSessionRemoved(sessionId);
}
