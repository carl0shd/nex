import { readFile, stat } from "fs/promises";
import { posix, relative, resolve, sep } from "path";

export interface ProjectFiles {
  read: (path: string) => Promise<string | null>;
  isDirectory: (path: string) => Promise<boolean>;
}

const MAX_BYTES = 512 * 1024;

export const repoPath = (...parts: string[]) => {
  const joined = posix.normalize(posix.join(...parts.filter(Boolean)));
  return joined === "." ? "" : joined.replace(/^\.\//, "").replace(/\/$/, "");
};

function insideRoot(root: string, path: string): string | null {
  const absolute = resolve(root, path);
  const inside = relative(root, absolute);
  if (inside.startsWith(`..${sep}`) || inside === "..") return null;
  return absolute;
}

export function projectFiles(root: string): ProjectFiles {
  return {
    isDirectory: async (path) => {
      const absolute = insideRoot(root, path);
      if (absolute === null) return false;
      try {
        return (await stat(absolute)).isDirectory();
      } catch {
        return false;
      }
    },
    read: async (path) => {
      const absolute = insideRoot(root, path);
      if (absolute === null || absolute === resolve(root)) return null;
      try {
        if ((await stat(absolute)).size > MAX_BYTES) return null;
        return await readFile(absolute, "utf8");
      } catch {
        return null;
      }
    },
  };
}

export function memoryFiles(files: Readonly<Record<string, string>>): ProjectFiles {
  const isDirectory = async (path: string) => {
    const dir = repoPath(path);
    return Object.keys(files).some((file) => dir === "" || file.startsWith(`${dir}/`));
  };
  return { read: async (path) => files[repoPath(path)] ?? null, isDirectory };
}
