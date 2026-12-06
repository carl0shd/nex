import { mkdirSync, readdirSync, readFileSync, statSync, watch, type FSWatcher } from "fs";
import { join } from "path";
import { pastClaudeSessions } from "@native/agents/agent-history";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import { forgetCount, sourceOf } from "@native/memory/brains";
import { memoryChanged, sendMemoryEvent } from "@native/memory/events";
import { journalEvents, pageMentions, type PageMention } from "@native/memory/journal-parse";
import { memoryPaths } from "@native/memory/kioku";
import type { MemoryEvent, MemoryRef } from "@native/memory/types";

interface JournalFile {
  size: number;
  mtimeMs: number;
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
  if (known && known.size === stat.size && known.mtimeMs === stat.mtimeMs) return known;
  let content: string;
  try {
    content = readFileSync(path, "utf8");
  } catch {
    return known ?? null;
  }
  const events = journalEvents(content, { sessionId, claudeSessionId, sourceOf });
  const file = {
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    events,
    sent: known?.sent ?? new Set<string>(),
  };
  files.set(path, file);
  return file;
}

export function memoryEvents(sessionId: string): MemoryEvent[] {
  return claudeSessionsOf(sessionId).flatMap((claudeSessionId) => {
    const file = readJournal(claudeSessionId, sessionId);
    if (!file) return [];
    for (const event of file.events) file.sent.add(event.id);
    return file.events;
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
    sendMemoryEvent(event);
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
