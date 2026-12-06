import type { MemoryEvent, MemoryHit, MemoryRef, MemorySource } from "@native/memory/types";

export { journalEvents, parseJournalLine } from "@native/memory/journal-parse";

export type MemoryRowModel =
  | { kind: "used"; id: string; at: string; hits: MemoryHit[] }
  | { kind: "saved"; id: string; at: string; hit: MemoryHit };

const time = (at: string) => {
  const parsed = Date.parse(at);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const byTime = (a: { at: string }, b: { at: string }) => time(a.at) - time(b.at);

export const memoryKey = (ref: MemoryRef) => `${ref.brain}\n${ref.path}`;

const journalOf = (event: MemoryEvent) => event.id.slice(0, event.id.lastIndexOf(":"));

export function mergeMemoryEvents(
  current: readonly MemoryEvent[],
  incoming: readonly MemoryEvent[],
): MemoryEvent[] {
  const known = new Set(current.map((event) => event.id));
  const added = incoming.filter((event) => !known.has(event.id));
  return added.length > 0 ? [...current, ...added].sort(byTime) : [...current];
}

export function memoryRows(events: readonly MemoryEvent[]): MemoryRowModel[] {
  const used = new Map<string, Extract<MemoryRowModel, { kind: "used" }>>();
  const rows: MemoryRowModel[] = [];
  for (const event of [...events].sort(byTime)) {
    if (event.kind === "saved") {
      rows.push({ kind: "saved", id: event.id, at: event.at, hit: event.hit });
      continue;
    }
    const turn = `${journalOf(event)}#${event.turn}`;
    let row = used.get(turn);
    if (!row) {
      row = { kind: "used", id: `used:${event.id}`, at: event.at, hits: [] };
      used.set(turn, row);
      rows.push(row);
    }
    const seen = new Set(row.hits.map(memoryKey));
    for (const hit of event.hits) {
      if (seen.has(memoryKey(hit))) continue;
      seen.add(memoryKey(hit));
      row.hits.push(hit);
    }
  }
  return rows;
}

export const usedLabel = (count: number) => `Used ${count} ${count === 1 ? "memory" : "memories"}`;

export const memoryName = (source: MemorySource) => `${source.label} memory`;

export const savedLabel = (hit: MemoryHit) => `Saved to ${memoryName(hit.source)}`;

export const countLabel = (count: number) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? "memory" : "memories"}`;

const MONTH_DAY = { month: "short", day: "numeric" } as const;

export function memoryDate(value: string | null, now: number = Date.now()): string {
  if (!value) return "";
  const parsed = Date.parse(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(parsed)) return "";
  const date = new Date(parsed);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString("en-US", sameYear ? MONTH_DAY : { ...MONTH_DAY, year: "numeric" });
}
