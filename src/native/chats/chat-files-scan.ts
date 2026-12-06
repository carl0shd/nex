import { extname, sep } from "path";
import type { SessionFile } from "@native/chats/types";

export const MAX_DEPTH = 6;
export const MAX_FILES = 500;
export const WRITING_MS = 2000;
export const MAX_TEXT_BYTES = 256 * 1024;

const SKIPPED_FOLDERS = new Set(["node_modules"]);

const IMAGES = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".bmp", ".ico", ".svg"]);

export const skipEntry = (name: string, folder: boolean) =>
  name.startsWith(".") || (folder && SKIPPED_FOLDERS.has(name));

export const isImagePath = (path: string) => IMAGES.has(extname(path).toLowerCase());

export function isInside(root: string, target: string): boolean {
  const base = root.endsWith(sep) ? root.slice(0, -1) : root;
  return target === base || target.startsWith(base + sep);
}

export const isWriting = (modifiedAt: number, now: number) =>
  now - modifiedAt >= 0 && now - modifiedAt < WRITING_MS;

const SNIFF_BYTES = 8000;

export function looksBinary(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, SNIFF_BYTES);
  let control = 0;
  for (const byte of sample) {
    if (byte === 0) return true;
    if (byte < 7 || (byte > 13 && byte < 32)) control += 1;
  }
  return sample.length > 0 && control / sample.length > 0.1;
}

export function fileUrl(absolutePath: string): string {
  return `nex-file://${absolutePath.split("/").map(encodeURIComponent).join("/")}`;
}

export function sortFiles(files: readonly SessionFile[]): SessionFile[] {
  return [...files].sort((a, b) => b.modifiedAt - a.modifiedAt || a.path.localeCompare(b.path));
}

export function hiddenPath(relative: string): boolean {
  return relative.split(/[\\/]/).some((part, index, parts) => {
    if (!part) return false;
    return skipEntry(part, index < parts.length - 1);
  });
}
