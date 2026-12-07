import type { MemoryEvent, MemoryHit, MemorySource } from "@native/memory/types";

export interface JournalHit {
  brain: string;
  path: string;
  title: string;
}

export interface JournalEntry {
  at: string;
  turn: number;
  what: string;
  brain: string;
  label: string;
  path: string | null;
  title: string | null;
  hits: JournalHit[];
  call: string | null;
  words: string | null;
}

export type SourceOf = (brain: string, tier: string | null) => MemorySource;

const READS = new Set(["recalled", "searched", "opened"]);
const WRITES = new Set(["saved", "updated", "replaced", "merged", "promoted"]);

const text = (value: unknown) => (typeof value === "string" ? value : null);

const fileTitle = (path: string) =>
  (path.split("/").at(-1) ?? path).replace(/\.md$/, "").replaceAll("-", " ");

function toHit(value: unknown): JournalHit | null {
  if (!value || typeof value !== "object") return null;
  const hit = value as Record<string, unknown>;
  const brain = text(hit.brain);
  const path = text(hit.path);
  if (!brain || !path) return null;
  return { brain, path, title: text(hit.title) ?? fileTitle(path) };
}

export function parseJournalLine(line: string): JournalEntry | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const what = text(raw.what);
  const at = text(raw.at);
  if (!what || !at) return null;
  return {
    at,
    turn: typeof raw.turn === "number" ? raw.turn : 0,
    what,
    brain: text(raw.brain) ?? "",
    label: text(raw.label) ?? "",
    path: text(raw.path),
    title: text(raw.title),
    hits: Array.isArray(raw.hits)
      ? raw.hits.map(toHit).filter((hit): hit is JournalHit => hit !== null)
      : [],
    call: text(raw.call),
    words: text(raw.words),
  };
}

const splitList = (value: string) =>
  value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

export function tierFor(entry: Pick<JournalEntry, "brain" | "label">, brain: string) {
  const brains = splitList(entry.brain);
  const labels = splitList(entry.label);
  const index = brains.indexOf(brain);
  return labels[index] ?? (brains.length <= 1 ? (labels[0] ?? null) : null);
}

function entryHits(entry: JournalEntry): JournalHit[] {
  if (entry.what === "opened" || WRITES.has(entry.what)) {
    const brain = splitList(entry.brain)[0];
    return brain && entry.path
      ? [{ brain, path: entry.path, title: entry.title ?? fileTitle(entry.path) }]
      : [];
  }
  return entry.hits;
}

const entryKey = (entry: JournalEntry) =>
  [
    entry.turn,
    entry.what,
    entry.call ?? "",
    entry.path ?? entry.words ?? "",
    entry.hits.map((hit) => `${hit.brain}:${hit.path}`).join(","),
  ].join("|");

export interface JournalOptions {
  sessionId: string;
  claudeSessionId: string;
  sourceOf: SourceOf;
}

export interface JournalCursor {
  lines: number;
  seen: Set<string>;
}

export const newJournalCursor = (): JournalCursor => ({ lines: 0, seen: new Set() });

export function journalEventsFrom(
  lines: readonly string[],
  cursor: JournalCursor,
  options: JournalOptions,
): MemoryEvent[] {
  const events: MemoryEvent[] = [];
  for (const line of lines) {
    const index = cursor.lines++;
    const entry = line.trim() ? parseJournalLine(line) : null;
    if (!entry || !(READS.has(entry.what) || WRITES.has(entry.what))) continue;
    const key = entryKey(entry);
    if (cursor.seen.has(key)) continue;
    cursor.seen.add(key);
    const hits: MemoryHit[] = entryHits(entry).map((hit) => ({
      ...hit,
      source: options.sourceOf(hit.brain, tierFor(entry, hit.brain)),
      updatedAt: null,
    }));
    if (hits.length === 0) continue;
    const base = {
      id: `${options.claudeSessionId}:${index}`,
      sessionId: options.sessionId,
      at: entry.at,
      turn: entry.turn,
    };
    events.push(
      WRITES.has(entry.what)
        ? { ...base, kind: "saved", hit: hits[0] }
        : { ...base, kind: "recalled", hits },
    );
  }
  return events;
}

export function journalEvents(content: string, options: JournalOptions): MemoryEvent[] {
  return journalEventsFrom(content.split("\n"), newJournalCursor(), options);
}

const NEWLINE = 0x0a;
const utf8 = new TextDecoder();

export function completeLines(bytes: Uint8Array): { lines: string[]; bytes: number } {
  const end = bytes.lastIndexOf(NEWLINE);
  if (end < 0) return { lines: [], bytes: 0 };
  return { lines: utf8.decode(bytes.subarray(0, end)).split("\n"), bytes: end + 1 };
}

export interface PageMention {
  claudeSessionId: string;
  at: string;
  wrote: boolean;
}

export function pageMentions(
  content: string,
  claudeSessionId: string,
  ref: { brain: string; path: string },
): PageMention[] {
  const mentions: PageMention[] = [];
  for (const line of content.split("\n")) {
    const entry = line.trim() ? parseJournalLine(line) : null;
    if (!entry || !(READS.has(entry.what) || WRITES.has(entry.what))) continue;
    const named = entryHits(entry).some((hit) => hit.brain === ref.brain && hit.path === ref.path);
    if (named) mentions.push({ claudeSessionId, at: entry.at, wrote: WRITES.has(entry.what) });
  }
  return mentions;
}
