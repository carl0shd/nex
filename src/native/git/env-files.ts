import { constants, existsSync } from "fs";
import { copyFile, mkdir } from "fs/promises";
import { dirname, join, posix } from "path";
import { gitSilent } from "@native/git/git";

export const MAX_ENV_FILES = 50;

const SKIPPED = /(^|\/)(node_modules|\.git|\.worktrees|vendor|\.venv)\//;

export interface EnvFileCheck {
  inMain: (path: string) => boolean;
  inWorktree: (path: string) => boolean;
}

export function pickEnvFiles(listed: readonly string[], check: EnvFileCheck): string[] {
  return [...new Set(listed)]
    .filter((path) => posix.basename(path).startsWith(".env"))
    .filter((path) => !SKIPPED.test(path) && !path.startsWith("../") && !path.startsWith("/"))
    .filter((path) => check.inMain(path) && !check.inWorktree(path))
    .toSorted()
    .slice(0, MAX_ENV_FILES);
}

async function ignoredEnvFiles(root: string, repo: string): Promise<string[]> {
  const cwd = join(root, repo);
  if (!existsSync(cwd)) return [];
  const listed = await gitSilent(cwd, [
    "ls-files",
    "--others",
    "--ignored",
    "--exclude-standard",
    "--",
    ":(glob).env*",
    ":(glob)**/.env*",
  ]);
  return listed
    .split("\n")
    .filter(Boolean)
    .map((path) => posix.join(repo, path));
}

async function submodulePaths(root: string): Promise<string[]> {
  if (!existsSync(join(root, ".gitmodules"))) return [];
  const listed = await gitSilent(root, [
    "config",
    "--file",
    ".gitmodules",
    "--get-regexp",
    "\\.path$",
  ]);
  return listed
    .split("\n")
    .map((line) => line.split(" ").slice(1).join(" ").trim())
    .filter((path) => path && !path.startsWith("..") && !path.startsWith("/"));
}

export async function copyEnvFiles(mainPath: string, worktreePath: string): Promise<string[]> {
  const repos = ["", ...(await submodulePaths(mainPath))];
  const listed = (await Promise.all(repos.map((repo) => ignoredEnvFiles(mainPath, repo)))).flat();
  const picked = pickEnvFiles(listed, {
    inMain: (path) => existsSync(join(mainPath, path)),
    inWorktree: (path) => existsSync(join(worktreePath, path)),
  });
  const copied: string[] = [];
  for (const path of picked) {
    const target = join(worktreePath, path);
    try {
      await mkdir(dirname(target), { recursive: true });
      await copyFile(join(mainPath, path), target, constants.COPYFILE_EXCL);
      copied.push(path);
    } catch {
      continue;
    }
  }
  return copied;
}
