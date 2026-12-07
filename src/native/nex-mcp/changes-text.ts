export interface ChangedFile {
  path: string;
  status: "added" | "deleted" | "renamed" | "modified" | "binary";
  from: string | null;
  added: number;
  removed: number;
  patch: string;
}

export const DIFF_TEXT_MAX = 60_000;

const FILE_START = /^diff --git /gm;
const PATH_LINE = /^(---|\+\+\+) (?:[ab]\/)?(.+)$/;
const HEADER = /^diff --git a\/(.+) b\/(.+)$/;

function pathOrNull(raw: string | undefined): string | null {
  const path = raw?.replace(/\t$/, "");
  return !path || path === "/dev/null" ? null : path;
}

function statusOf(
  binary: boolean,
  renamed: boolean,
  before: string | null,
  after: string | null,
): ChangedFile["status"] {
  if (binary) return "binary";
  if (renamed) return "renamed";
  if (before === null && after !== null) return "added";
  if (after === null && before !== null) return "deleted";
  return "modified";
}

function fileOf(patch: string): ChangedFile {
  const lines = patch.split("\n");
  let before: string | null = null;
  let after: string | null = null;
  let renameFrom: string | null = null;
  let renameTo: string | null = null;
  let binary = false;
  let added = 0;
  let removed = 0;
  let inHunk = false;
  for (const line of lines) {
    if (line.startsWith("@@")) inHunk = true;
    else if (inHunk) {
      if (line.startsWith("+")) added += 1;
      else if (line.startsWith("-")) removed += 1;
    } else {
      const path = line.match(PATH_LINE);
      if (path?.[1] === "---") before = pathOrNull(path[2]);
      if (path?.[1] === "+++") after = pathOrNull(path[2]);
      if (line.startsWith("rename from ")) renameFrom = line.slice("rename from ".length);
      if (line.startsWith("rename to ")) renameTo = line.slice("rename to ".length);
      if (line.startsWith("Binary files ")) binary = true;
    }
  }
  const header = lines[0]?.match(HEADER);
  return {
    path: renameTo ?? after ?? before ?? header?.[2] ?? "",
    status: statusOf(binary, renameFrom !== null, before, after),
    from: renameFrom,
    added,
    removed,
    patch: patch.trimEnd(),
  };
}

export function parsePatch(patch: string): ChangedFile[] {
  const starts = [...patch.matchAll(FILE_START)].map((match) => match.index);
  return starts
    .map((start, index) => patch.slice(start, starts[index + 1] ?? patch.length))
    .map(fileOf)
    .filter((file) => file.path);
}

const STATUS_WORD: Record<ChangedFile["status"], string> = {
  added: "new",
  deleted: "deleted",
  renamed: "renamed",
  modified: "",
  binary: "binary",
};

export function changesText(files: readonly ChangedFile[]): string {
  if (files.length === 0) return "Nothing changed: everything is pushed and the folder is clean.";
  const added = files.reduce((sum, file) => sum + file.added, 0);
  const removed = files.reduce((sum, file) => sum + file.removed, 0);
  const rows = files.map((file) => {
    const word = STATUS_WORD[file.status];
    const from = file.from ? ` (from ${file.from})` : "";
    return `- ${file.path}${from} +${file.added} −${file.removed}${word ? ` · ${word}` : ""}`;
  });
  const count = files.length === 1 ? "1 file" : `${files.length} files`;
  return [`${count} changed, +${added} −${removed}:`, ...rows].join("\n");
}

export function diffText(files: readonly ChangedFile[], max = DIFF_TEXT_MAX): string {
  let text = "";
  for (const [index, file] of files.entries()) {
    const next = text ? `${text}\n${file.patch}` : file.patch;
    if (next.length > max) {
      const left = files.length - index;
      const rest = left === 1 ? "1 more file" : `${left} more files`;
      const cut = `… ${rest} cut here. Ask for one file with path.`;
      return text ? `${text}\n${cut}` : `${file.patch.slice(0, max)}\n… cut here.`;
    }
    text = next;
  }
  return text;
}
