import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { QuickCommand, Session, Terminal } from "@native/db/types";
import { createTerminalForSession } from "@native/agents/agent-terminal";
import { publishSession } from "@native/chats/session-events";
import { sessionPlace } from "@native/chats/session-place";
import { sameName } from "@native/nex-mcp/args";
import { isAlive, killTerminal, spawnTerminal, unmarkTerminalFresh } from "@native/pty/manager";

export type QuickCommandResult = { ok: true } | { ok: false; message: string };

const NO_COMMAND = "This project has no quick command with that name";

export function sessionQuickCommands(sessionId: string): QuickCommand[] {
  const place = sessionPlace(sessionId);
  if (!place || place.session.kind === "chat") return [];
  return place.codeProject?.quickCommands ?? [];
}

export const sessionShells = (sessionId: string): Terminal[] =>
  terminalRepo.getBySession(sessionId).filter((terminal) => terminal.type === "shell");

export const findShell = (sessionId: string, name: string) =>
  sessionShells(sessionId).find((terminal) => sameName(terminal.name, name)) ?? null;

export function closeShell(terminal: Terminal): void {
  killTerminal(terminal.id);
  unmarkTerminalFresh(terminal.id);
  terminalRepo.remove(terminal.id);
}

export function startShell(session: Session, command: QuickCommand): Terminal {
  const ended = findShell(session.id, command.name);
  if (ended) closeShell(ended);
  const terminal = createTerminalForSession({
    sessionId: session.id,
    type: "shell",
    name: command.name,
    runCommand: command.command,
  });
  spawnTerminal({
    id: terminal.id,
    type: "shell",
    command: null,
    args: [],
    cwd: session.worktreePath,
    env: terminal.env,
    runCommand: command.command,
  });
  return terminal;
}

export function runQuickCommand(sessionId: string, name: string): QuickCommandResult {
  const place = sessionPlace(sessionId);
  const command = sessionQuickCommands(sessionId).find((item) => sameName(item.name, name));
  if (!place || !command) return { ok: false, message: NO_COMMAND };
  const running = findShell(sessionId, command.name);
  if (running && isAlive(running.id)) return { ok: true };
  startShell(place.session, command);
  publishSession(sessionId);
  return { ok: true };
}

export function stopQuickCommand(sessionId: string, name: string): QuickCommandResult {
  const command = sessionQuickCommands(sessionId).find((item) => sameName(item.name, name));
  if (!command) return { ok: false, message: NO_COMMAND };
  const terminal = findShell(sessionId, command.name);
  if (!terminal) return { ok: true };
  closeShell(terminal);
  publishSession(sessionId);
  return { ok: true };
}
