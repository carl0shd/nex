import {
  closeSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  rmSync,
  statSync,
  watch,
} from "fs";
import { homedir } from "os";
import { basename, dirname, join } from "path";
import { StringDecoder } from "string_decoder";
import * as agentAccountRepo from "@native/db/repositories/agent-account.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import { pastClaudeSessions } from "@native/agents/agent-history";
import { claudeCopyPlan, encodeCwd } from "@native/agents/session-copy";
import { queuedCommandAsUser } from "@native/agents/steering";

export { encodeCwd };

export interface TranscriptCursor {
  path: string;
  offset: number;
}

export interface TranscriptChunk {
  path: string | null;
  offset: number;
  reset: boolean;
  entries: unknown[];
}

const KEPT_TYPES = new Set(["user", "assistant", "system"]);
const MAX_TEXT = 6_000;
const WATCH_DEBOUNCE_MS = 120;

function configRoots(terminalId: string): { cwd: string; roots: string[] } | null {
  const terminal = terminalRepo.getById(terminalId);
  const session = terminal ? sessionRepo.getById(terminal.sessionId) : null;
  if (!terminal || !session) return null;
  const account = session.accountId ? agentAccountRepo.getById(session.accountId) : null;
  const defaultRoot = join(homedir(), ".claude");
  const roots = account && account.configDir !== defaultRoot ? [account.configDir] : [];
  return { cwd: terminal.cwd, roots: [...roots, defaultRoot] };
}

function projectDirs(terminalId: string, cwd?: string): string[] {
  const context = configRoots(terminalId);
  if (!context) return [];
  return context.roots.map((root) => join(root, "projects", encodeCwd(cwd ?? context.cwd)));
}

function newestTranscript(dirs: string[]): string | null {
  let newest: { path: string; mtime: number } | null = null;
  for (const dir of dirs) {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.endsWith(".jsonl")) continue;
      const path = join(dir, entry);
      try {
        const mtime = statSync(path).mtimeMs;
        if (!newest || mtime > newest.mtime) newest = { path, mtime };
      } catch {
        /* removed while scanning */
      }
    }
  }
  return newest?.path ?? null;
}

function sessionFile(dirs: string[], claudeSessionId: string): string | null {
  for (const dir of dirs) {
    const path = join(dir, `${claudeSessionId}.jsonl`);
    try {
      statSync(path);
      return path;
    } catch {
      /* not in this root */
    }
  }
  return null;
}

export function transcriptPath(terminalId: string): string | null {
  const dirs = projectDirs(terminalId);
  const claudeSessionId = terminalRepo.getById(terminalId)?.agentSessionId;
  // Only terminals from before session ids were stored may adopt the folder's newest transcript.
  if (claudeSessionId) return sessionFile(dirs, claudeSessionId);
  return newestTranscript(dirs);
}

function pastEntries(terminalId: string, currentPath: string): unknown[] {
  const terminal = terminalRepo.getById(terminalId);
  if (!terminal) return [];
  const dirs = projectDirs(terminalId);
  return pastClaudeSessions(terminal.sessionId).flatMap((claudeSessionId) => {
    const path = sessionFile(dirs, claudeSessionId);
    return path && path !== currentPath ? readFrom(path, 0).entries : [];
  });
}

const clip = (text: unknown) =>
  typeof text === "string" && text.length > MAX_TEXT ? text.slice(-MAX_TEXT) : text;

export function slim(entry: Record<string, unknown>): Record<string, unknown> {
  const result = entry.toolUseResult;
  if (result && typeof result === "object") {
    const copy = { ...(result as Record<string, unknown>) };
    const file = copy.file as Record<string, unknown> | undefined;
    if (file && typeof file === "object") copy.file = { ...file, content: undefined };
    copy.stdout = clip(copy.stdout);
    copy.stderr = clip(copy.stderr);
    copy.content = clip(copy.content);
    copy.originalFile = undefined;
    entry = { ...entry, toolUseResult: copy };
  }
  const message = entry.message as { content?: unknown } | undefined;
  if (message && Array.isArray(message.content)) {
    entry = {
      ...entry,
      message: {
        ...message,
        content: message.content.map((block: Record<string, unknown>) =>
          block.type === "tool_result" ? { ...block, content: clip(block.content) } : block,
        ),
      },
    };
  }
  return entry;
}

function readFrom(
  path: string,
  offset: number,
  { sidechain = false }: { sidechain?: boolean } = {},
): { entries: unknown[]; offset: number } {
  let size: number;
  try {
    size = statSync(path).size;
  } catch {
    return { entries: [], offset };
  }
  if (size <= offset) return { entries: [], offset: Math.min(offset, size) };

  const fd = openSync(path, "r");
  const buffer = Buffer.alloc(size - offset);
  try {
    readSync(fd, buffer, 0, buffer.length, offset);
  } finally {
    closeSync(fd);
  }
  const text = new StringDecoder("utf8").write(buffer);
  const lastBreak = text.lastIndexOf("\n");
  if (lastBreak < 0) return { entries: [], offset };

  const complete = text.slice(0, lastBreak);
  const entries: unknown[] = [];
  for (const line of complete.split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      const entry = queuedCommandAsUser(parsed) ?? parsed;
      if (KEPT_TYPES.has(entry.type as string) && Boolean(entry.isSidechain) === sidechain) {
        entries.push(slim(entry));
      }
    } catch {
      /* partial or corrupt line */
    }
  }
  return { entries, offset: offset + Buffer.byteLength(text.slice(0, lastBreak + 1)) };
}

interface SubagentMeta {
  toolUseId?: unknown;
}

function subagentFile(dir: string, toolUseId: string): string | null {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  for (const name of names) {
    if (!name.endsWith(".meta.json")) continue;
    try {
      const meta = JSON.parse(readFileSync(join(dir, name), "utf8")) as SubagentMeta;
      if (meta.toolUseId === toolUseId) return join(dir, name.replace(/\.meta\.json$/, ".jsonl"));
    } catch {
      /* unreadable meta */
    }
  }
  return null;
}

export function readSubagentTranscript(terminalId: string, toolUseId: string): unknown[] {
  const terminal = terminalRepo.getById(terminalId);
  if (!terminal) return [];
  const claudeIds = [terminal.agentSessionId, ...pastClaudeSessions(terminal.sessionId)].filter(
    (id): id is string => Boolean(id),
  );
  for (const dir of projectDirs(terminalId)) {
    for (const claudeId of claudeIds) {
      const path = subagentFile(join(dir, claudeId, "subagents"), toolUseId);
      if (path) return readFrom(path, 0, { sidechain: true }).entries;
    }
  }
  return [];
}

export function readTranscript(
  terminalId: string,
  cursor: TranscriptCursor | null,
): TranscriptChunk {
  const path = transcriptPath(terminalId);
  if (!path) return { path: null, offset: 0, reset: cursor !== null, entries: [] };
  const reset = !cursor || cursor.path !== path;
  const { entries, offset } = readFrom(path, reset ? 0 : cursor.offset);
  return {
    path,
    offset,
    reset,
    entries: reset ? [...pastEntries(terminalId, path), ...entries] : entries,
  };
}

export function watchTranscript(terminalId: string, onChange: () => void): () => void {
  let timer: NodeJS.Timeout | null = null;
  const notify = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, WATCH_DEBOUNCE_MS);
  };
  const watchers = projectDirs(terminalId).flatMap((dir) => {
    try {
      mkdirSync(dir, { recursive: true });
      return [watch(dir, notify)];
    } catch {
      return [];
    }
  });
  return () => {
    if (timer) clearTimeout(timer);
    for (const watcher of watchers) watcher.close();
  };
}

export function carryTranscript(terminalId: string, toConfigDir: string): void {
  const from = transcriptPath(terminalId);
  const cwd = terminalRepo.getById(terminalId)?.cwd;
  if (!from || !cwd) return;
  const dir = join(toConfigDir, "projects", encodeCwd(cwd));
  const to = join(dir, basename(from));
  if (from === to || existsSync(to)) return;
  mkdirSync(dir, { recursive: true });
  copyFileSync(from, to);
}

export function transcriptAt(terminalId: string, cwd: string): string | null {
  const claudeSessionId = terminalRepo.getById(terminalId)?.agentSessionId;
  const dirs = projectDirs(terminalId, cwd);
  return claudeSessionId ? sessionFile(dirs, claudeSessionId) : newestTranscript(dirs);
}

export function copyClaudeSessions(terminalId: string, toCwd: string): void {
  const terminal = terminalRepo.getById(terminalId);
  const context = configRoots(terminalId);
  if (!terminal || !context) return;
  const current = transcriptPath(terminalId);
  const ids = [
    current ? basename(current, ".jsonl") : "",
    terminal.agentSessionId ?? "",
    ...pastClaudeSessions(terminal.sessionId),
  ];
  const plan = claudeCopyPlan({ roots: context.roots, ids, fromCwd: context.cwd, toCwd });
  for (const step of plan) {
    if (!existsSync(step.from) || existsSync(step.to)) continue;
    mkdirSync(dirname(step.to), { recursive: true });
    cpSync(step.from, step.to, { recursive: true, force: false, errorOnExist: false });
  }
}

export function removeClaudeProjectDirs(terminalId: string, cwd: string): void {
  for (const dir of projectDirs(terminalId, cwd)) rmSync(dir, { recursive: true, force: true });
}
