import { watch, type FSWatcher } from "fs";
import { execFile } from "child_process";
import { join } from "path";

const DEBOUNCE_MS = 250;
const MAX_WAIT_MS = 1000;

// A single `yarn install` or build would otherwise reset the debounce timer
// forever. Cheaper than a full gitignore evaluation.
const IGNORED_SEGMENTS = new Set([
  "node_modules",
  ".git",
  "dist",
  "out",
  "build",
  "target",
  ".next",
  ".turbo",
  ".venv",
  ".cache",
  ".pnpm-store",
  "__pycache__",
]);

// Nex's own `git diff` refreshes the index, so an index write alone would make it reload itself.
const SELF_WRITTEN = new Set(["index", "index.lock"]);

interface WorktreeWatch {
  watchers: FSWatcher[];
  listeners: Set<() => void>;
  timer: NodeJS.Timeout | null;
  firstEvent: number;
  lastEvent: number;
  version: number;
}

type WatchedPath = "tree" | "gitDir" | "remoteRefs";

const watches = new Map<string, WorktreeWatch>();
let sequence = 0;

export function isIgnored(relativePath: string | null): boolean {
  if (!relativePath) return false;
  return relativePath.split("/").some((segment) => IGNORED_SEGMENTS.has(segment));
}

const inGitDir = (relativePath: string | null) =>
  relativePath === ".git" || Boolean(relativePath?.startsWith(".git/"));

// Bumped on every file event in the tree, so anything cached for a watched worktree can
// check it is still current; undefined while nothing watches it.
export function worktreeVersion(worktreePath: string): number | undefined {
  return watches.get(worktreePath)?.version;
}

function gitPath(worktreePath: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("git", ["rev-parse", ...args], { cwd: worktreePath }, (err, stdout) => {
      resolve(err ? null : stdout.trim() || null);
    });
  });
}

function flush(entry: WorktreeWatch): void {
  const now = Date.now();
  const quietIn = entry.lastEvent + DEBOUNCE_MS - now;
  const deadlineIn = entry.firstEvent + MAX_WAIT_MS - now;
  if (quietIn > 0 && deadlineIn > 0) {
    entry.timer = setTimeout(() => flush(entry), Math.min(quietIn, deadlineIn));
    return;
  }
  entry.timer = null;
  for (const listener of entry.listeners) listener();
}

function notify(entry: WorktreeWatch): void {
  const now = Date.now();
  entry.lastEvent = now;
  if (entry.timer) return;
  entry.firstEvent = now;
  entry.timer = setTimeout(() => flush(entry), DEBOUNCE_MS);
}

export function nudgeWorktree(worktreePath: string): void {
  const entry = watches.get(worktreePath);
  if (entry) notify(entry);
}

function addWatcher(entry: WorktreeWatch, path: string, kind: WatchedPath): void {
  try {
    const watcher = watch(path, { recursive: kind !== "gitDir", persistent: false }, (_, file) => {
      const name = typeof file === "string" ? file : null;
      if (kind === "tree") {
        if (!inGitDir(name)) entry.version = ++sequence;
        if (isIgnored(name)) return;
      }
      if (kind === "gitDir" && name !== null && SELF_WRITTEN.has(name)) return;
      notify(entry);
    });
    watcher.on("error", () => watcher.close());
    entry.watchers.push(watcher);
  } catch {
    /* the path may have been removed underneath us */
  }
}

async function startWatchers(worktreePath: string, entry: WorktreeWatch): Promise<void> {
  addWatcher(entry, worktreePath, "tree");

  // Commits and staging land in the worktree's git dir, which lives outside the
  // worktree itself for linked worktrees and so is missed by the tree watcher.
  const gitDir = await gitPath(worktreePath, ["--absolute-git-dir"]);
  if (!gitDir || watches.get(worktreePath) !== entry) return;
  addWatcher(entry, gitDir, "gitDir");

  // A push moves the branch on origin, which the diff starts from; those refs live in the shared git dir.
  const commonDir = await gitPath(worktreePath, ["--path-format=absolute", "--git-common-dir"]);
  if (!commonDir || watches.get(worktreePath) !== entry) return;
  addWatcher(entry, join(commonDir, "refs", "remotes"), "remoteRefs");
}

// Watches are shared per worktree and torn down with the last listener.
export function watchWorktree(worktreePath: string, onChange: () => void): () => void {
  let entry = watches.get(worktreePath);

  if (!entry) {
    entry = {
      watchers: [],
      listeners: new Set(),
      timer: null,
      firstEvent: 0,
      lastEvent: 0,
      version: ++sequence,
    };
    watches.set(worktreePath, entry);
    void startWatchers(worktreePath, entry);
  }

  entry.listeners.add(onChange);

  return () => {
    const current = watches.get(worktreePath);
    if (!current) return;
    current.listeners.delete(onChange);
    if (current.listeners.size > 0) return;

    watches.delete(worktreePath);
    if (current.timer) clearTimeout(current.timer);
    for (const watcher of current.watchers) watcher.close();
    current.watchers.length = 0;
  };
}
