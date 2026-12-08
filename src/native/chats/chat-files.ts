import { watch, type Dirent } from "fs";
import { open, readdir, realpath, stat } from "fs/promises";
import { join, relative, resolve } from "path";
import * as sessionRepo from "@native/db/repositories/session.repo";
import {
  MAX_DEPTH,
  MAX_FILES,
  MAX_TEXT_BYTES,
  WRITING_MS,
  fileUrl,
  hiddenPath,
  isImagePath,
  isInside,
  isWriting,
  looksBinary,
  skipEntry,
  sortFiles,
} from "@native/chats/chat-files-scan";
import { filesFolder } from "@native/chats/branchable";
import type { SessionFile, SessionFilePreview } from "@native/chats/types";

const DEBOUNCE_MS = 200;
const MAX_WAIT_MS = 1000;

function chatFolder(sessionId: string): string | null {
  const session = sessionRepo.getById(sessionId);
  return session ? filesFolder(session) : null;
}

async function realFolder(sessionId: string): Promise<string | null> {
  const folder = chatFolder(sessionId);
  if (!folder) return null;
  return realpath(folder).catch(() => null);
}

const entriesOf = (folder: string): Promise<Dirent[]> =>
  readdir(folder, { withFileTypes: true }).catch(() => []);

export async function listSessionFiles(sessionId: string): Promise<SessionFile[]> {
  const root = await realFolder(sessionId);
  if (!root) return [];
  const now = Date.now();
  const files: SessionFile[] = [];
  const walk = async (folder: string, depth: number): Promise<void> => {
    for (const entry of await entriesOf(folder)) {
      if (files.length >= MAX_FILES) return;
      const folderEntry = entry.isDirectory();
      if (skipEntry(entry.name, folderEntry)) continue;
      const path = join(folder, entry.name);
      if (folderEntry) {
        if (depth < MAX_DEPTH) await walk(path, depth + 1);
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await stat(path).catch(() => null);
      if (!info) continue;
      files.push({
        path: relative(root, path),
        size: info.size,
        modifiedAt: info.mtimeMs,
        writing: isWriting(info.mtimeMs, now),
      });
    }
  };
  await walk(root, 1);
  return sortFiles(files);
}

async function readText(path: string, size: number): Promise<SessionFilePreview> {
  const handle = await open(path, "r");
  try {
    const length = Math.min(size, MAX_TEXT_BYTES);
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    const bytes = buffer.subarray(0, bytesRead);
    if (looksBinary(bytes)) return { kind: "binary" };
    return { kind: "text", text: bytes.toString("utf8"), truncated: size > MAX_TEXT_BYTES };
  } finally {
    await handle.close();
  }
}

export async function readSessionFile(
  sessionId: string,
  path: string,
): Promise<SessionFilePreview> {
  const root = await realFolder(sessionId);
  if (!root) throw new Error("This conversation has no folder of its own");
  const target = await realpath(resolve(root, path)).catch(() => null);
  if (!target || target === root || !isInside(root, target)) {
    throw new Error("That file isn’t in this chat’s folder");
  }
  const info = await stat(target);
  if (!info.isFile()) return { kind: "binary" };
  if (isImagePath(target)) return { kind: "image", url: fileUrl(target) };
  return readText(target, info.size);
}

export function watchSessionFiles(sessionId: string, onChange: () => void): () => void {
  const folder = chatFolder(sessionId);
  if (!folder) return () => {};
  let debounce: NodeJS.Timeout | null = null;
  let firstAt = 0;
  let settle: NodeJS.Timeout | null = null;
  const fire = () => {
    debounce = null;
    firstAt = 0;
    onChange();
    if (settle) clearTimeout(settle);
    settle = setTimeout(() => {
      settle = null;
      onChange();
    }, WRITING_MS + 100);
  };
  const changed = () => {
    const now = Date.now();
    if (!firstAt) firstAt = now;
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(fire, now - firstAt >= MAX_WAIT_MS ? 0 : DEBOUNCE_MS);
  };
  let watcher: ReturnType<typeof watch> | null = null;
  try {
    watcher = watch(folder, { recursive: true, persistent: false }, (_event, filename) => {
      const name = typeof filename === "string" ? filename : null;
      if (name && hiddenPath(name)) return;
      changed();
    });
    watcher.on("error", () => watcher?.close());
  } catch {
    watcher = null;
  }
  return () => {
    watcher?.close();
    if (debounce) clearTimeout(debounce);
    if (settle) clearTimeout(settle);
  };
}
