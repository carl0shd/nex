import type { TaskEnvService, TaskEnvState } from "@native/environments/types";

const ESC = String.fromCharCode(27);
const BEL = String.fromCharCode(7);
const OSC = new RegExp(`${ESC}\\][^${BEL}${ESC}]*(?:${BEL}|${ESC}\\\\)`, "g");
const CSI = new RegExp(`${ESC}\\[[0-9;?]*[ -/]*[@-~]`, "g");
const OTHER_ESCAPE = new RegExp(`${ESC}[@-Z\\\\-_]`, "g");
const CONTROL = new RegExp(
  `[${String.fromCharCode(0)}-${String.fromCharCode(8)}\\v\\f${String.fromCharCode(14)}-${String.fromCharCode(31)}${String.fromCharCode(127)}]`,
  "g",
);

export const TITLE_MAX = 80;

export function terminalLines(raw: string): string[] {
  const clean = raw
    .replace(OSC, "")
    .replace(CSI, "")
    .replace(OTHER_ESCAPE, "")
    .replace(/\r\n/g, "\n");
  const lines = clean.split("\n").map((line) => {
    const redrawn = line.split("\r").filter(Boolean).at(-1) ?? "";
    return redrawn.replace(CONTROL, "").trimEnd();
  });
  while (lines.length > 0 && !lines[0]) lines.shift();
  while (lines.length > 0 && !lines.at(-1)) lines.pop();
  return lines;
}

export function tailText(lines: readonly string[], tail: number): string {
  const shown = lines.slice(-Math.max(1, tail));
  const hidden = lines.length - shown.length;
  return [hidden > 0 ? `… ${hidden} earlier lines` : "", ...shown].filter(Boolean).join("\n");
}

export function cleanTitle(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX).trimEnd();
}

export function appendNote(existing: string, text: string): string {
  const addition = text.trim();
  const before = existing.trimEnd();
  return before ? `${before}\n\n${addition}\n` : `${addition}\n`;
}

const STOP_WORDS = new Set(
  "a an the to of for and in on with it this that is are be from by el la los las un una unos unas de del al y o en con por para que se lo su es".split(
    " ",
  ),
);
const SLUG_WORDS = 4;

export function handoffSlug(title: string): string {
  const words = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((word) => word && !STOP_WORDS.has(word))
    .slice(0, SLUG_WORDS);
  return words.length > 0 ? words.join("-") : "task-from-chat";
}

export function* nameCandidates(base: string): Generator<string> {
  yield base;
  for (let suffix = 2; ; suffix++) yield `${base}-${suffix}`;
}

function serviceLine(service: TaskEnvService): string {
  const where = [
    service.url,
    service.localPort ? `localhost:${service.localPort}` : null,
    service.main ? "main" : null,
  ].filter(Boolean);
  const state = service.detail ? `${service.state} (${service.detail})` : service.state;
  return `- ${service.name}: ${[state, ...where].join(" · ")}`;
}

function statusLine(state: TaskEnvState): string {
  if (state.status === "queued" && state.waiting) {
    const why =
      state.waiting.reason === "count"
        ? `${state.waiting.running} of ${state.waiting.max} environments already run`
        : `it needs memory (${state.waiting.usedGb} of ${state.waiting.budgetGb} GB in use)`;
    return `Status: waiting to start, because ${why}`;
  }
  if (state.status === "down" && state.down) {
    const code = state.down.code === null ? "" : ` with code ${state.down.code}`;
    return `Status: ${state.down.service} stopped${code}: ${state.down.line}`;
  }
  if (state.status === "failed") return `Status: failed${state.error ? `: ${state.error}` : ""}`;
  if (state.status === "paused") return "Status: paused";
  return `Status: ${state.status === "none" ? "not started" : state.status}`;
}

export function envStatusText(state: TaskEnvState): string {
  const blocked = (state.blockedPorts ?? []).map(
    (port) => `- localhost:${port.port} is used by another app`,
  );
  return [
    statusLine(state),
    state.services.length > 0 ? "Services:" : "",
    ...state.services.map(serviceLine),
    blocked.length > 0 ? "Ports:" : "",
    ...blocked,
  ]
    .filter(Boolean)
    .join("\n");
}

export interface CommandEntry {
  name: string;
  command: string | null;
  running: boolean;
  port: number | null;
}

export function commandsText(entries: readonly CommandEntry[]): string {
  if (entries.length === 0) return "This project has no quick commands.";
  return entries
    .map((entry) => {
      const state = entry.running
        ? `running${entry.port ? ` on localhost:${entry.port}` : ""}`
        : "not running";
      const command = entry.command ? `: ${entry.command}` : " (terminal)";
      return `- ${entry.name}${command} · ${state}`;
    })
    .join("\n");
}

export interface TaskInfo {
  title: string;
  kind: "worktree" | "folder" | "chat";
  workspace: string | null;
  project: { name: string; path: string } | null;
  branch: string;
  baseBranch: string;
  folder: string;
  parent: string | null;
  agent: string | null;
  automatic: string | null;
}

const KIND_LINES: Record<TaskInfo["kind"], string> = {
  worktree: "task in a git worktree of its own",
  folder: "task in the project folder",
  chat: "chat",
};

export function taskInfoText(info: TaskInfo): string {
  return [
    `Title: ${info.title || "untitled"}`,
    `Kind: ${KIND_LINES[info.kind]}`,
    info.workspace && `Workspace: ${info.workspace}`,
    info.project ? `Project: ${info.project.name} (${info.project.path})` : "Project: none",
    info.branch && `Branch: ${info.branch}${info.baseBranch ? `, from ${info.baseBranch}` : ""}`,
    `Working folder: ${info.folder}`,
    info.agent && `Agent: ${info.agent}`,
    info.parent && `Started by: ${info.parent}`,
    info.automatic && `Automatic run: ${info.automatic}`,
  ]
    .filter(Boolean)
    .join("\n");
}
