import { setTimeout as wait } from "timers/promises";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { Terminal } from "@native/db/types";
import { createTerminalForSession } from "@native/agents/agent-terminal";
import { readAgentSettings } from "@native/agents/agent-settings";
import { BLOCK_CREDIT_MESSAGE, CREDIT_PATTERN } from "@native/agents/attribution";
import { requestPermission } from "@native/agents/permissions";
import { publishSession } from "@native/chats/session-events";
import { countArg, sameName, stringArg } from "@native/nex-mcp/args";
import {
  nexToolName,
  type NexTool,
  type NexToolContext,
  type NexToolResult,
} from "@native/nex-mcp/registry";
import {
  SHELL_KEYS,
  freeShellName,
  isShellKey,
  sendNeedsConsent,
  shellAccess,
  shellsText,
  tailText,
  terminalLines,
} from "@native/nex-mcp/tool-text";
import {
  getSnapshot,
  getTerminalRuntimes,
  isAlive,
  killTerminal,
  spawnTerminal,
  unmarkTerminalFresh,
  writeToTerminal,
} from "@native/pty/manager";

const READ_LINES = 80;
const READ_LINES_MAX = 400;
const REPLY_LINES = 60;
const POLL_MS = 200;
const QUIET_MS = 600;
const OPEN_WAIT_MS = 1500;
const SEND_WAIT_S = 3;
const SEND_WAIT_MAX_S = 30;
const KEY_NAMES = Object.keys(SHELL_KEYS);

const openedByClaude = new Set<string>();
const shellsAllowed = new Set<string>();

export const markClaudeShell = (terminalId: string) => openedByClaude.add(terminalId);

export function forgetShells(sessionId: string): void {
  shellsAllowed.delete(sessionId);
  for (const terminal of terminalRepo.getBySession(sessionId)) openedByClaude.delete(terminal.id);
}

export const shellsOf = (sessionId: string): Terminal[] =>
  terminalRepo.getBySession(sessionId).filter((terminal) => terminal.type === "shell");

export const findShell = (sessionId: string, name: string) =>
  shellsOf(sessionId).find((terminal) => sameName(terminal.name, name)) ?? null;

export function shellOutput(terminal: Terminal, tail: number): string {
  const lines = terminalLines(getSnapshot(terminal.id)?.data ?? "");
  return lines.length > 0 ? tailText(lines, tail) : "";
}

export function closeShell(terminal: Terminal): void {
  killTerminal(terminal.id);
  unmarkTerminalFresh(terminal.id);
  terminalRepo.remove(terminal.id);
  openedByClaude.delete(terminal.id);
}

export function spawnShell(terminal: Terminal, runCommand: string | null = null): void {
  spawnTerminal({
    id: terminal.id,
    type: "shell",
    command: null,
    args: [],
    cwd: terminal.cwd,
    env: terminal.env,
    runCommand,
  });
}

function noShell(sessionId: string, name: string): NexToolResult {
  const names = shellsOf(sessionId).map((terminal) => terminal.name);
  return {
    text: `There is no shell ${name}. Shells: ${names.join(", ") || "none"}.`,
    isError: true,
  };
}

async function outputAfter(terminal: Terminal, from: number, maxMs: number): Promise<string> {
  const started = Date.now();
  let length = from;
  let changedAt = started;
  while (Date.now() - started < maxMs) {
    await wait(POLL_MS);
    const now = getSnapshot(terminal.id)?.data.length ?? 0;
    if (now !== length) {
      length = now;
      changedAt = Date.now();
    } else if (now > from && Date.now() - changedAt >= QUIET_MS) break;
  }
  const data = getSnapshot(terminal.id)?.data ?? "";
  const lines = terminalLines(data.length >= from ? data.slice(from) : data);
  return lines.length > 0 ? tailText(lines, REPLY_LINES) : "";
}

async function mayUseShell(
  context: NexToolContext,
  ask: { tool: string; input: Record<string, unknown>; typed: string; needsConsent: boolean },
): Promise<NexToolResult | null> {
  if (CREDIT_PATTERN.test(ask.typed)) return { text: BLOCK_CREDIT_MESSAGE, isError: true };
  const { mode } = readAgentSettings(context.sessionId);
  const access = shellAccess(ask.needsConsent, mode, shellsAllowed.has(context.sessionId));
  if (access.kind === "refuse") return { text: access.reason, isError: true };
  if (access.kind === "free") return null;
  const answer = await requestPermission({
    sessionId: context.sessionId,
    tool: nexToolName(ask.tool),
    input: ask.input,
    suggestions: ["shells"],
  });
  if (answer.behavior !== "allow") {
    const said = answer.message ? ` and said: ${answer.message}` : "";
    return { text: `The user denied it${said}.`, isError: true };
  }
  if (answer.remember) shellsAllowed.add(context.sessionId);
  return null;
}

const listShells: NexTool = {
  name: "shells",
  description:
    "List the shells (terminals) of this conversation in Nex: the user's, the ones you opened and the quick commands, with their state and ports.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  handler: (_input, { sessionId }) => {
    const runtimes = getTerminalRuntimes();
    return {
      text: shellsText(
        shellsOf(sessionId).map((terminal) => ({
          name: terminal.name,
          running: isAlive(terminal.id),
          port: runtimes[terminal.id]?.port ?? null,
          byClaude: openedByClaude.has(terminal.id),
        })),
      ),
    };
  },
};

const openShell: NexTool = {
  name: "shell_open",
  description:
    "Open a new shell in this conversation's Shell tab, in its working folder, optionally running a command there. Use it for long-running or interactive work the user should be able to watch and take over (a dev server, a watcher, a REPL); use Bash for quick one-off commands. Running a command asks the user first.",
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string", description: "A short name for its tab, like tests or server." },
      command: { type: "string" },
    },
    additionalProperties: false,
  },
  handler: async (input, context) => {
    const command = stringArg(input, "command");
    const taken = shellsOf(context.sessionId).map((terminal) => terminal.name);
    const name = freeShellName(stringArg(input, "name") || "Shell", taken);
    const refused = await mayUseShell(context, {
      tool: "shell_open",
      input: { name, command },
      typed: command,
      needsConsent: Boolean(command),
    });
    if (refused) return refused;
    const terminal = createTerminalForSession({
      sessionId: context.sessionId,
      type: "shell",
      name,
      runCommand: command || undefined,
    });
    markClaudeShell(terminal.id);
    spawnShell(terminal, command || null);
    publishSession(context.sessionId);
    const output = await outputAfter(terminal, 0, OPEN_WAIT_MS);
    const opened = command ? `Opened ${name} running ${command}.` : `Opened ${name}.`;
    return {
      text: [`${opened} Read it with shell_read, type in it with shell_send.`, output]
        .filter(Boolean)
        .join("\n\n"),
    };
  },
};

const sendToShell: NexTool = {
  name: "shell_send",
  description: `Type into a shell of this conversation and read what it printed back. text is typed and then Enter is pressed (submit false leaves it unsent); key presses one of ${KEY_NAMES.join(", ")} after it, such as ctrl-c to stop what runs. Typing, enter, up, down and tab ask the user first; so does any key in a shell the user opened.`,
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      text: { type: "string" },
      submit: { type: "boolean" },
      key: { type: "string", enum: KEY_NAMES },
      wait: {
        type: "integer",
        description: `Seconds to wait for output, ${SEND_WAIT_S} by default, ${SEND_WAIT_MAX_S} at most. It returns sooner once the output goes quiet.`,
      },
    },
    required: ["name"],
    additionalProperties: false,
  },
  handler: async (input, context) => {
    const name = stringArg(input, "name");
    const terminal = findShell(context.sessionId, name);
    if (!terminal) return noShell(context.sessionId, name);
    const text = typeof input.text === "string" ? input.text : "";
    const key = stringArg(input, "key");
    if (key && !isShellKey(key)) {
      return { text: `Unknown key ${key}. Keys: ${KEY_NAMES.join(", ")}.`, isError: true };
    }
    if (!text && !key) return { text: "Say what to type or which key to press.", isError: true };
    const submit = text !== "" && input.submit !== false;
    const refused = await mayUseShell(context, {
      tool: "shell_send",
      input: { name: terminal.name, ...(text && { text }), ...(key && { key }) },
      typed: text,
      needsConsent: sendNeedsConsent(text, key, openedByClaude.has(terminal.id)),
    });
    if (refused) return refused;
    if (!isAlive(terminal.id)) {
      spawnShell(terminal);
      await wait(OPEN_WAIT_MS);
    }
    const from = getSnapshot(terminal.id)?.data.length ?? 0;
    const keys = [
      text,
      submit ? SHELL_KEYS.enter : "",
      key && isShellKey(key) ? SHELL_KEYS[key] : "",
    ];
    writeToTerminal(terminal.id, keys.join(""));
    const seconds = countArg(input, "wait", SEND_WAIT_S, SEND_WAIT_MAX_S);
    const output = await outputAfter(terminal, from, seconds * 1000);
    return {
      text: output ? `${terminal.name}:\n${output}` : `${terminal.name} printed nothing yet.`,
    };
  },
};

const readShell: NexTool = {
  name: "shell_read",
  description:
    "Read the latest output of a shell in this conversation: the user's, one you opened, a quick command or Setup.",
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string" },
      tail: { type: "integer", description: `Lines to read, ${READ_LINES} by default.` },
    },
    required: ["name"],
    additionalProperties: false,
  },
  handler: (input, context) => {
    const name = stringArg(input, "name");
    const terminal = findShell(context.sessionId, name);
    if (!terminal) return noShell(context.sessionId, name);
    const output = shellOutput(terminal, countArg(input, "tail", READ_LINES, READ_LINES_MAX));
    const state = isAlive(terminal.id) ? "running" : "not running";
    return {
      text: output
        ? `${terminal.name} (${state}):\n${output}`
        : `${terminal.name} (${state}) printed nothing yet.`,
    };
  },
};

const closeShellTool: NexTool = {
  name: "shell_close",
  description:
    "Close a shell of this conversation, stopping whatever runs in it. Closing one the user opened asks them first.",
  inputSchema: {
    type: "object",
    properties: { name: { type: "string" } },
    required: ["name"],
    additionalProperties: false,
  },
  handler: async (input, context) => {
    const name = stringArg(input, "name");
    const terminal = findShell(context.sessionId, name);
    if (!terminal) return noShell(context.sessionId, name);
    const refused = await mayUseShell(context, {
      tool: "shell_close",
      input: { name: terminal.name },
      typed: "",
      needsConsent: !openedByClaude.has(terminal.id),
    });
    if (refused) return refused;
    closeShell(terminal);
    publishSession(context.sessionId);
    return { text: `Closed ${terminal.name}.` };
  },
};

export const shellTools: readonly NexTool[] = [
  listShells,
  openShell,
  sendToShell,
  readShell,
  closeShellTool,
];
