export type WorktreeChangeKind = "M" | "A" | "D";

export interface WorktreeFileTotals {
  path: string;
  status: WorktreeChangeKind;
  added: number;
  removed: number;
}

export interface WorktreeTotals {
  added: number;
  removed: number;
  files: WorktreeFileTotals[];
  tooLarge: boolean;
}

export const BINARY_SNIFF_BYTES = 8000;
const NEWLINE = 10;

function changeKind(letter: string): WorktreeChangeKind {
  if (letter === "A") return "A";
  if (letter === "D") return "D";
  return "M";
}

function lineCount(value: string): number {
  return value === "-" ? 0 : Number(value) || 0;
}

// Reads `git diff --raw --numstat -z`: every raw record first, then every numstat record,
// where a rename or copy carries its source and destination as two extra fields.
export function parseRawNumstat(output: string): WorktreeFileTotals[] {
  const fields = output.split("\0");
  const kinds = new Map<string, WorktreeChangeKind>();
  const files: WorktreeFileTotals[] = [];
  let index = 0;
  while (index < fields.length) {
    const field = fields[index];
    if (field.startsWith(":")) {
      const letter = field.split(" ")[4]?.[0] ?? "M";
      const twoPaths = letter === "R" || letter === "C";
      const path = fields[index + (twoPaths ? 2 : 1)] ?? "";
      kinds.set(path, changeKind(letter));
      index += twoPaths ? 3 : 2;
      continue;
    }
    const firstTab = field.indexOf("\t");
    const secondTab = firstTab < 0 ? -1 : field.indexOf("\t", firstTab + 1);
    if (secondTab < 0) {
      index++;
      continue;
    }
    const inline = field.slice(secondTab + 1);
    const path = inline || (fields[index + 2] ?? "");
    index += inline ? 1 : 3;
    if (!path) continue;
    files.push({
      path,
      status: kinds.get(path) ?? "M",
      added: lineCount(field.slice(0, firstTab)),
      removed: lineCount(field.slice(firstTab + 1, secondTab)),
    });
  }
  return files;
}

// Matches what `git diff --no-index /dev/null <file>` adds: binary files count as no lines.
export function countAddedLines(content: Uint8Array): number {
  if (content.length === 0) return 0;
  if (content.subarray(0, BINARY_SNIFF_BYTES).includes(0)) return 0;
  let lines = 0;
  let at = content.indexOf(NEWLINE);
  while (at >= 0) {
    lines++;
    at = content.indexOf(NEWLINE, at + 1);
  }
  return content[content.length - 1] === NEWLINE ? lines : lines + 1;
}

export function sumTotals(files: WorktreeFileTotals[], tooLarge = false): WorktreeTotals {
  let added = 0;
  let removed = 0;
  for (const file of files) {
    added += file.added;
    removed += file.removed;
  }
  return { added, removed, files, tooLarge };
}
