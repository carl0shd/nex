import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import { closeAgent } from "@native/agents/agent-runner";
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
