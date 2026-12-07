import { createHash } from "crypto";
import { BINARY_SNIFF_BYTES } from "@native/git/diff-totals";

export type UntrackedFile =
  | { kind: "file"; content: Uint8Array; executable: boolean }
  | { kind: "link"; target: string };

const NEWLINE = 10;
const NO_NEWLINE_MARKER = "\\ No newline at end of file\n";
const ABBREV = 7;
const QUOTE = 0x22;
const BACKSLASH = 0x5c;

// Git C-quotes these names (with core.quotepath=false, only quotes, backslashes and control bytes).
export function gitQuotes(path: string): boolean {
  for (let index = 0; index < path.length; index++) {
    const code = path.charCodeAt(index);
    if (code < 0x20 || code === 0x7f || code === QUOTE || code === BACKSLASH) return true;
  }
  return false;
}

function blobId(content: Uint8Array): string {
  return createHash("sha1")
    .update(`blob ${content.length}\0`)
    .update(content)
    .digest("hex")
    .slice(0, ABBREV);
}

function hunk(content: Uint8Array): string {
  const text = Buffer.from(content.buffer, content.byteOffset, content.byteLength).toString("utf8");
  const endsWithNewline = content[content.length - 1] === NEWLINE;
  const lines = (endsWithNewline ? text.slice(0, -1) : text).split("\n");
  const range = lines.length === 1 ? "+1" : `+1,${lines.length}`;
  let body = `@@ -0,0 ${range} @@\n`;
  for (const line of lines) body += `+${line}\n`;
  return endsWithNewline ? body : body + NO_NEWLINE_MARKER;
}

// What `git diff --no-index -- /dev/null <path>` prints from the worktree, without the spawn.
export function untrackedPatch(path: string, file: UntrackedFile): string {
  const content = file.kind === "link" ? Buffer.from(file.target) : file.content;
  const mode = file.kind === "link" ? "120000" : file.executable ? "100755" : "100644";
  const header =
    `diff --git a/${path} b/${path}\n` +
    `new file mode ${mode}\n` +
    `index 0000000..${blobId(content)}\n`;
  if (content.length === 0) return header;
  if (content.subarray(0, BINARY_SNIFF_BYTES).includes(0)) {
    return `${header}Binary files /dev/null and b/${path} differ\n`;
  }
  const label = path.includes(" ") ? `b/${path}\t` : `b/${path}`;
  return `${header}--- /dev/null\n+++ ${label}\n${hunk(content)}`;
}
