import {
  closeSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  statSync,
  watch,
  type FSWatcher,
} from "fs";
import { join } from "path";
import { pastClaudeSessions } from "@native/agents/agent-history";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import { forgetCount, sourceOf } from "@native/memory/brains";
import { memoryChanged, sendMemoryEvent } from "@native/memory/events";
import {
  completeLines,
  journalEventsFrom,
  newJournalCursor,
  pageMentions,
  type JournalCursor,
  type PageMention,
} from "@native/memory/journal-parse";
import { memoryPaths } from "@native/memory/kioku";
import type { MemoryEvent, MemoryRef } from "@native/memory/types";

interface JournalFile {
  ino: number;
  size: number;
  mtimeMs: number;
  offset: number;
  cursor: JournalCursor;
  events: MemoryEvent[];
  sent: Set<string>;
}

const files = new Map<string, JournalFile>();
const owners = new Map<string, string>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
let watcher: FSWatcher | null = null;

const journalPath = (claudeSessionId: string) =>
  join(memoryPaths().sessionsDir, `${claudeSessionId}.jsonl`);

function refreshOwners() {
  owners.clear();
  for (const terminal of terminalRepo.getAll()) {
    if (terminal.type !== "agent") continue;
    if (terminal.agentSessionId) owners.set(terminal.agentSessionId, terminal.sessionId);
    for (const past of pastClaudeSessions(terminal.sessionId)) owners.set(past, terminal.sessionId);
  }
}

function ownerOf(claudeSessionId: string): string | null {
  if (!owners.has(claudeSessionId)) refreshOwners();
  return owners.get(claudeSessionId) ?? null;
}

function claudeSessionsOf(sessionId: string): string[] {
  const current = terminalRepo
    .getBySession(sessionId)
    .filter((terminal) => terminal.type === "agent" && terminal.agentSessionId)
    .map((terminal) => terminal.agentSessionId as string);
  return [...new Set([...pastClaudeSessions(sessionId), ...current])];
}

function readBytes(path: string, from: number, to: number): Buffer | null {
  let fd: number;
  try {
    fd = openSync(path, "r");
  } catch {
    return null;
  }
  try {
    const buffer = Buffer.allocUnsafe(Math.max(to - from, 0));
    return buffer.subarray(0, readSync(fd, buffer, 0, buffer.length, from));
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

const emptyJournal = (ino: number, sent: Set<string>): JournalFile => ({
  ino,
  size: 0,
  mtimeMs: 0,
  offset: 0,
  cursor: newJournalCursor(),
  events: [],
  sent,
});

function readJournal(claudeSessionId: string, sessionId: string): JournalFile | null {
  const path = journalPath(claudeSessionId);
  let stat;
  try {
    stat = statSync(path);
  } catch {
    files.delete(path);
    return null;
  }
  const known = files.get(path);
  if (
    known &&
    known.ino === stat.ino &&
    known.size === stat.size &&
    known.mtimeMs === stat.mtimeMs
  ) {
    return known;
  }
  const rewritten = !known || known.ino !== stat.ino || stat.size < known.offset;
  const file = rewritten ? emptyJournal(stat.ino, known?.sent ?? new Set()) : known;
  const bytes = readBytes(path, file.offset, stat.size);
  if (!bytes) return known ?? null;
  const { lines, bytes: consumed } = completeLines(bytes);
  const options = { sessionId, claudeSessionId, sourceOf };
  for (const event of journalEventsFrom(lines, file.cursor, options)) file.events.push(event);
  file.offset += consumed;
  file.ino = stat.ino;
  file.size = stat.size;
  file.mtimeMs = stat.mtimeMs;
  files.set(path, file);
  return file;
}

export function memoryEvents(sessionId: string): MemoryEvent[] {
  return claudeSessionsOf(sessionId).flatMap((claudeSessionId) => {
    const file = readJournal(claudeSessionId, sessionId);
    if (!file) return [];
    for (const event of file.events) file.sent.add(event.id);
    return file.events.map((event) =>
      event.sessionId === sessionId ? event : { ...event, sessionId },
    );
  });
}

function journalChanged(claudeSessionId: string) {
  const sessionId = ownerOf(claudeSessionId);
  if (!sessionId) return;
  const file = readJournal(claudeSessionId, sessionId);
  if (!file) return;
  let wrote = false;
  for (const event of file.events) {
    if (file.sent.has(event.id)) continue;
    file.sent.add(event.id);
    sendMemoryEvent(event.sessionId === sessionId ? event : { ...event, sessionId });
    if (event.kind === "saved") {
      forgetCount(event.hit.brain);
      wrote = true;
    }
  }
  if (wrote) memoryChanged();
}

export function startJournal(): void {
  if (watcher) return;
  const dir = memoryPaths().sessionsDir;
  try {
    mkdirSync(dir, { recursive: true });
    watcher = watch(dir, (_event, filename) => {
      const name = filename?.toString();
      if (!name?.endsWith(".jsonl")) return;
      const claudeSessionId = name.slice(0, -".jsonl".length);
      clearTimeout(timers.get(claudeSessionId));
      timers.set(
        claudeSessionId,
        setTimeout(() => {
          timers.delete(claudeSessionId);
          journalChanged(claudeSessionId);
        }, 120),
      );
    });
    watcher.on("error", () => stopJournal());
  } catch (error) {
    console.warn("Couldn't follow the memory journal:", error);
  }
}

export function stopJournal(): void {
  watcher?.close();
  watcher = null;
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
}

export interface SessionMention extends PageMention {
  sessionId: string | null;
}

export function mentionsOf(ref: MemoryRef): SessionMention[] {
  const dir = memoryPaths().sessionsDir;
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => name.endsWith(".jsonl"));
  } catch {
    return [];
  }
  refreshOwners();
  return names.flatMap((name) => {
    const claudeSessionId = name.slice(0, -".jsonl".length);
    let content: string;
    try {
      content = readFileSync(join(dir, name), "utf8");
    } catch {
      return [];
    }
    if (!content.includes(ref.path)) return [];
    const sessionId = owners.get(claudeSessionId) ?? null;
    return pageMentions(content, claudeSessionId, ref).map((mention) => ({
      ...mention,
      sessionId,
    }));
  });
}
