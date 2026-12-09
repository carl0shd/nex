import type { WorktreePatch } from "@native/git/git";

export interface OmittedFile {
  path: string;
  added: number;
  removed: number;
  reason: "size" | "budget";
}

export interface ShownWorktreePatch extends WorktreePatch {
  omitted: OmittedFile[];
}

export const MAX_SHOWN_FILE_LINES = 3000;
export const MAX_SHOWN_FILE_BYTES = 300 * 1024;
export const MAX_SHOWN_LINES = 100_000;
export const MAX_SHOWN_BYTES = 10 * 1024 * 1024;

const SECTION = "\ndiff --git ";

function sectionStarts(patch: string): number[] {
  const starts = patch.startsWith("diff --git ") ? [0] : [];
  for (let at = patch.indexOf(SECTION); at !== -1; at = patch.indexOf(SECTION, at + 1)) {
    starts.push(at + 1);
  }
  return starts;
}

function bodyStart(section: string): number {
  if (section.startsWith("@@")) return 0;
  const at = section.indexOf("\n@@");
  return at === -1 ? -1 : at + 1;
}

function countChanges(body: string) {
  let added = 0;
  let removed = 0;
  for (let at = 0; at < body.length;) {
    const end = body.indexOf("\n", at);
    const first = body[at];
    if (first === "+") added++;
    else if (first === "-") removed++;
    at = end === -1 ? body.length : end + 1;
  }
  return { added, removed };
}

function headerPath(header: string): string | null {
  const lines = header.split("\n");
  const target = lines.find((line) => line.startsWith("+++ "))?.slice(4);
  const source = lines.find((line) => line.startsWith("--- "))?.slice(4);
  const name = (target && target !== "/dev/null" ? target : source)?.replace(/\t$/, "");
  if (!name || name === "/dev/null" || name.startsWith('"')) return null;
  return /^[ab]\//.test(name) ? name.slice(2) : name;
}

// Past these a file's hunks are left out, and past the budget every later file's: the viewer parses
// and highlights on the main thread, and a stray fixture of 100k lines froze the whole window.
export function trimLargeFiles(patch: string): { patch: string; omitted: OmittedFile[] } {
  const starts = sectionStarts(patch);
  const omitted: OmittedFile[] = [];
  let trimmed = "";
  let kept = 0;
  let lines = 0;
  let bytes = 0;
  starts.forEach((start, index) => {
    const end = starts[index + 1] ?? patch.length;
    const section = patch.slice(start, end);
    const body = bodyStart(section);
    if (body === -1) return;
    const counts = countChanges(section.slice(body));
    const changed = counts.added + counts.removed;
    const big = section.length > MAX_SHOWN_FILE_BYTES || changed > MAX_SHOWN_FILE_LINES;
    const spent =
      !big && (lines + changed > MAX_SHOWN_LINES || bytes + section.length > MAX_SHOWN_BYTES);
    const header = section.slice(0, body);
    const path = big || spent ? headerPath(header) : null;
    if (!path) {
      lines += changed;
      bytes += section.length;
      return;
    }
    if (spent) lines = bytes = Infinity;
    omitted.push({ path, ...counts, reason: big ? "size" : "budget" });
    trimmed += patch.slice(kept, start) + header;
    kept = end;
  });
  if (omitted.length === 0) return { patch, omitted };
  return { patch: trimmed + patch.slice(kept), omitted };
}
