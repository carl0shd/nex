import { join, sep } from "path";

export const FULL_SCAN_EVERY_MS = 60 * 60_000;
export const PRUNE_CHUNK = 500;

export function stalePaths(stored: readonly string[], seen: ReadonlySet<string>): string[] {
  return stored.filter((path) => !seen.has(path));
}

export function chunked<T>(items: readonly T[], size = PRUNE_CHUNK): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
}

export type TranscriptChange = { kind: "file"; path: string } | { kind: "unknown" } | null;

// Only `<project>/<session>.jsonl` counts, like listTranscriptFiles; subagent transcripts sit deeper.
export function transcriptChange(projectsRoot: string, filename: string | null): TranscriptChange {
  if (filename === null) return { kind: "unknown" };
  const parts = filename.split(sep).filter(Boolean);
  if (parts.length !== 2 || !parts[1].endsWith(".jsonl")) return null;
  return { kind: "file", path: join(projectsRoot, parts[0], parts[1]) };
}

export const fullScanDue = (lastFullAt: number, now: number) =>
  lastFullAt === 0 || now - lastFullAt >= FULL_SCAN_EVERY_MS || now < lastFullAt;
