import type { MemoryHit, MemoryRef, MemorySource } from "@native/memory/types";

const HIDDEN_SECTIONS = new Set(["see also", "changelog"]);

export function cleanBody(body: string, title?: string): string {
  const kept: string[] = [];
  let hiding = false;
  for (const line of body.replace(/\r\n/g, "\n").split("\n")) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) hiding = HIDDEN_SECTIONS.has(heading[1].toLowerCase());
    if (!hiding) kept.push(line);
  }
  const text = kept.join("\n").trim();
  const firstLine = text.split("\n")[0] ?? "";
  if (
    title &&
    firstLine.replace(/^#\s+/, "").trim() === title.trim() &&
    firstLine.startsWith("#")
  ) {
    return text.slice(firstLine.length).trim();
  }
  return text;
}

const text = (value: unknown) => (typeof value === "string" && value ? value : null);

export function searchHit(
  raw: unknown,
  sourceOf: (brain: string) => MemorySource,
): MemoryHit | null {
  if (!raw || typeof raw !== "object") return null;
  const hit = raw as Record<string, unknown>;
  const brain = text(hit.brain);
  const path = text(hit.path);
  if (!brain || !path) return null;
  return {
    brain,
    path,
    title: text(hit.title) ?? path,
    source: sourceOf(brain),
    updatedAt: text(hit.touched) ?? text(hit.created),
  };
}

export const refKey = (ref: MemoryRef) => `${ref.brain}\n${ref.path}`;

export function mergeHits(lists: readonly (readonly MemoryHit[])[], limit: number): MemoryHit[] {
  const merged: MemoryHit[] = [];
  const seen = new Set<string>();
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let rank = 0; rank < longest && merged.length < limit; rank++) {
    for (const list of lists) {
      const hit = list[rank];
      if (!hit || seen.has(refKey(hit))) continue;
      seen.add(refKey(hit));
      merged.push(hit);
      if (merged.length === limit) break;
    }
  }
  return merged;
}

const ERROR_COPY: Record<string, string> = {
  not_found: "This memory isn’t there anymore.",
  brain_unknown: "This memory isn’t on this Mac.",
  brain_not_cloned: "This memory isn’t on this Mac.",
  timeout: "Memory took too long to answer.",
  spawn: "Memory couldn’t start.",
};

export function errorCopy(code: string | null | undefined): string {
  return (code && ERROR_COPY[code]) || "Something went wrong with memory.";
}
