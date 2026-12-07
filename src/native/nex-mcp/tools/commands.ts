import { setTimeout as wait } from "timers/promises";
import type { QuickCommand, Terminal } from "@native/db/types";
import { createTerminalForSession } from "@native/agents/agent-terminal";
import { publishSession } from "@native/chats/session-events";
import { sameName, stringArg } from "@native/nex-mcp/args";
import type { NexTool, NexToolContext, NexToolResult } from "@native/nex-mcp/registry";
import { commandsText, type CommandEntry } from "@native/nex-mcp/tool-text";
import {
  closeShell,
  findShell,
  markClaudeShell,
  shellOutput,
  shellsOf,
  spawnShell,
} from "@native/nex-mcp/tools/shells";
import { getTerminalRuntimes, isAlive } from "@native/pty/manager";

const FIRST_OUTPUT_MS = 1500;
const FIRST_OUTPUT_LINES = 20;

const notChat = ({ session }: NexToolContext) => session.kind !== "chat";

const quickCommands = ({ codeProject }: NexToolContext): QuickCommand[] =>
  codeProject?.quickCommands ?? [];

const findCommand = (context: NexToolContext, name: string) =>
  quickCommands(context).find((command) => sameName(command.name, name)) ?? null;

const commandNames = (context: NexToolContext) =>
  quickCommands(context)
    .map((command) => command.name)
    .join(", ") || "none";

const noCommand = (context: NexToolContext, name: string): NexToolResult => ({
  text: `There is no quick command ${name}. Quick commands: ${commandNames(context)}.`,
  isError: true,
});

function startShell(context: NexToolContext, command: QuickCommand): Terminal {
  const ended = findShell(context.sessionId, command.name);
  if (ended) closeShell(ended);
  const terminal = createTerminalForSession({
    sessionId: context.sessionId,
    type: "shell",
    name: command.name,
    runCommand: command.command,
  });
  markClaudeShell(terminal.id);
  spawnShell(terminal, command.command);
  return terminal;
}

const listCommands: NexTool = {
  name: "commands",
  description:
    "List this project's quick commands in Nex (dev servers, watchers and the like the user set up) and which of them run in this task now, with their ports.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  available: notChat,
  handler: (_input, context) => {
    const runtimes = getTerminalRuntimes();
    const terminals = shellsOf(context.sessionId);
    const quick = quickCommands(context);
    const entries: CommandEntry[] = [
      ...quick.map((command) => {
        const terminal = terminals.find((item) => sameName(item.name, command.name));
        return {
          name: command.name,
          command: command.command,
          running: Boolean(terminal && isAlive(terminal.id)),
          port: (terminal && runtimes[terminal.id]?.port) ?? null,
        };
      }),
      ...terminals
        .filter((terminal) => !quick.some((command) => sameName(command.name, terminal.name)))
        .filter((terminal) => isAlive(terminal.id))
        .map((terminal) => ({
          name: terminal.name,
          command: null,
          running: true,
          port: runtimes[terminal.id]?.port ?? null,
        })),
    ];
    return { text: commandsText(entries) };
  },
};

const runCommand: NexTool = {
  name: "run_command",
  description:
    "Run one of this project's quick commands in its own terminal in Nex, where the user can watch it. Running one that already runs leaves it alone; one that ended starts again.",
  inputSchema: {
    type: "object",
    properties: { name: { type: "string" } },
    required: ["name"],
    additionalProperties: false,
  },
  available: notChat,
  handler: async (input, context) => {
    const name = stringArg(input, "name");
    const command = findCommand(context, name);
    if (!command) return noCommand(context, name);
    const running = findShell(context.sessionId, command.name);
    if (running && isAlive(running.id)) {
      return { text: `${command.name} is already running. Read it with shell_read.` };
    }
    const terminal = startShell(context, command);
    publishSession(context.sessionId);
    await wait(FIRST_OUTPUT_MS);
    const output = shellOutput(terminal, FIRST_OUTPUT_LINES);
    return {
      text: [`Started ${command.name} (${command.command}). Read more with shell_read.`, output]
        .filter(Boolean)
        .join("\n\n"),
    };
  },
};

const stopCommand: NexTool = {
  name: "stop_command",
  description: "Stop a quick command running in this task and close its terminal.",
  inputSchema: {
    type: "object",
    properties: { name: { type: "string" } },
    required: ["name"],
    additionalProperties: false,
  },
  available: notChat,
  handler: (input, context) => {
    const name = stringArg(input, "name");
    const command = findCommand(context, name);
    if (!command) return noCommand(context, name);
    const terminal = findShell(context.sessionId, command.name);
    if (!terminal) return { text: `${command.name} isn't running.` };
    closeShell(terminal);
    publishSession(context.sessionId);
    return { text: `Stopped ${command.name}.` };
  },
};

export const commandTools: readonly NexTool[] = [listCommands, runCommand, stopCommand];
