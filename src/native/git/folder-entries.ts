import type { Dirent } from "fs";
import { readdir } from "fs/promises";
import { join } from "path";

export const MAX_FOLDER_FILES = 5000;
const MAX_DEPTH = 6;
const SKIPPED_FOLDERS = new Set(["node_modules"]);

const skipEntry = (name: string, folder: boolean) =>
  name.startsWith(".") || (folder && SKIPPED_FOLDERS.has(name));

export interface FolderEntry {
  path: string;
  type: "file" | "folder";
}

const entriesOf = (folder: string): Promise<Dirent[]> =>
  readdir(folder, { withFileTypes: true }).catch(() => []);

export async function readFolderEntries(
  root: string,
  maxFiles = MAX_FOLDER_FILES,
): Promise<FolderEntry[]> {
  const folders: FolderEntry[] = [];
  const files: FolderEntry[] = [];
  const walk = async (relative: string, depth: number): Promise<void> => {
    for (const entry of await entriesOf(join(root, relative))) {
      if (files.length >= maxFiles) return;
      const isFolder = entry.isDirectory();
      if (skipEntry(entry.name, isFolder)) continue;
      const path = relative ? `${relative}/${entry.name}` : entry.name;
      if (isFolder) {
        if (depth >= MAX_DEPTH) continue;
        folders.push({ path, type: "folder" });
        await walk(path, depth + 1);
      } else if (entry.isFile()) {
        files.push({ path, type: "file" });
      }
    }
  };
  await walk("", 1);
  return [...folders, ...files];
}
