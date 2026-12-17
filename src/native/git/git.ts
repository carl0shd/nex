import { execFile } from "child_process";
import { existsSync, readFileSync, appendFileSync, mkdirSync, rmSync } from "fs";
import { lstat, readFile, readlink } from "fs/promises";
import { dirname, join, resolve as resolvePath } from "path";
import {
  countAddedLines,
  parseRawNumstat,
  sumTotals,
  type WorktreeFileTotals,
  type WorktreeTotals,
} from "@native/git/diff-totals";
import { readFolderEntries } from "@native/git/folder-entries";
import { innermostSubmodule, prefixMovedPaths } from "@native/git/submodule-paths";
import { gitQuotes, untrackedPatch, type UntrackedFile } from "@native/git/untracked-patch";
import { nudgeWorktree, worktreeVersion } from "@native/git/watcher";
import { runJob, type JobTier } from "@native/jobs/jobs";
import { lowPriority } from "@native/jobs/qos";
import { worktreeTier } from "@native/jobs/tiers";
import { COMPOSE_OVERRIDE } from "@native/environments/task-env-plan";

export type { WorktreeFileTotals, WorktreeTotals } from "@native/git/diff-totals";

const RAW_MAX_BUFFER = 64 * 1024 * 1024;
const READ_TIMEOUT_MS = 60_000;

interface GitRun {
  error: Error | null;
  stdout: string;
  stderr: string;
}

interface GitRunOptions {
  maxBuffer?: number;
  timeout?: number;
}

function runGit(cwd: string, args: string[], options: GitRunOptions = {}): Promise<GitRun> {
  const [command, argv] = lowPriority("git", args);
  return new Promise((resolve) => {
    execFile(
      command,
      argv,
      { cwd, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" }, ...options },
      (error, stdout, stderr) => resolve({ error, stdout: stdout || "", stderr: stderr || "" }),
    );
  });
}

async function git(cwd: string, args: string[]): Promise<string> {
  const { error, stdout, stderr } = await runGit(cwd, args);
  if (error) throw new Error(stderr.trim() || error.message);
  return stdout.trim();
}

export async function gitSilent(cwd: string, args: string[]): Promise<string> {
  return (await runGit(cwd, args)).stdout.trim();
}

// Returns stdout regardless of exit code or trimming. Used for `git diff`,
// where `--no-index` exits non-zero by design and trailing newlines matter.
async function gitDiffRaw(cwd: string, args: string[]): Promise<string> {
  return (await runGit(cwd, args, { maxBuffer: RAW_MAX_BUFFER, timeout: READ_TIMEOUT_MS })).stdout;
}

// Trailing newlines are preserved: they are part of the file contents.
async function gitReadRaw(cwd: string, args: string[]): Promise<string | null> {
  const { error, stdout } = await runGit(cwd, args, { maxBuffer: RAW_MAX_BUFFER });
  return error ? null : stdout;
}

async function gitOk(cwd: string, args: string[]): Promise<boolean> {
  return (await runGit(cwd, args)).error == null;
}

/** Reads a NUL-separated path list, which is the only form safe for odd filenames. */
async function listPaths(cwd: string, args: string[]): Promise<string[]> {
  const output = await gitDiffRaw(cwd, args);
  return output.split("\0").filter(Boolean);
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function countUncommitted(worktreePath: string): Promise<number> {
  const output = await gitSilent(worktreePath, ["status", "--porcelain"]);
  return output ? output.split("\n").length : 0;
}

export async function isGitRepo(path: string): Promise<boolean> {
  try {
    await git(path, ["rev-parse", "--is-inside-work-tree"]);
    return true;
  } catch {
    return false;
  }
}

export function isGitCheckout(path: string): boolean {
  if (!path) return false;
  for (let folder = resolvePath(path); ; folder = dirname(folder)) {
    if (existsSync(join(folder, ".git"))) return true;
    if (dirname(folder) === folder) return false;
  }
}

export async function branchRefs(repo: string): Promise<Set<string>> {
  const output = await gitSilent(repo, [
    "for-each-ref",
    "--format=%(refname)",
    "refs/heads/",
    "refs/remotes/origin/",
  ]);
  const names = output
    .split("\n")
    .map((ref) => ref.replace(/^refs\/heads\/|^refs\/remotes\/origin\//, "").trim())
    .filter((name) => name && name !== "HEAD");
  return new Set(names);
}

export async function detectBaseBranch(repo: string): Promise<string> {
  try {
    const ref = await git(repo, ["symbolic-ref", "refs/remotes/origin/HEAD"]);
    const branch = ref.replace("refs/remotes/origin/", "");
    if (branch) return branch;
  } catch {
    await gitSilent(repo, ["remote", "set-head", "origin", "--auto"]);
  }

  try {
    const ref = await git(repo, ["symbolic-ref", "refs/remotes/origin/HEAD"]);
    const branch = ref.replace("refs/remotes/origin/", "");
    if (branch) return branch;
  } catch {
    /* empty */
  }

  return "main";
}

export async function fetchOrigin(repo: string): Promise<void> {
  await gitSilent(repo, ["fetch", "origin", "--quiet"]);
}

export async function listBranches(repo: string): Promise<string[]> {
  const output = await gitSilent(repo, [
    "for-each-ref",
    "--format=%(refname:short)",
    "refs/heads/",
    "refs/remotes/",
  ]);
  if (!output) return [];
  const seen = new Set<string>();
  const branches: string[] = [];
  for (const raw of output.split("\n")) {
    const name = raw.replace(/^origin\//, "").trim();
    if (!name || name === "HEAD" || seen.has(name)) continue;
    seen.add(name);
    branches.push(name);
  }
  return branches.sort((a, b) => a.localeCompare(b));
}

export async function refExists(repo: string, ref: string): Promise<boolean> {
  return (await gitSilent(repo, ["rev-parse", "--verify", "--quiet", ref])) !== "";
}

export async function createWorktree(
  repo: string,
  branch: string,
  path: string,
  base: string,
): Promise<void> {
  await git(repo, ["worktree", "add", "-b", branch, path, base, "--quiet"]);
}

export interface Submodule {
  name: string;
  path: string;
  url?: string;
}

export function parseSubmodules(listed: string): Submodule[] {
  const byName = new Map<string, Partial<Submodule>>();
  for (const line of listed.split("\n")) {
    const match = /^submodule\.(.+)\.(path|url) (.+)$/.exec(line.trim());
    if (!match) continue;
    const [, name = "", key, value] = match;
    byName.set(name, { ...byName.get(name), name, [key === "url" ? "url" : "path"]: value });
  }
  return [...byName.values()].filter((entry): entry is Submodule => Boolean(entry.path));
}

export const sameRemote = (url: string) =>
  url
    .trim()
    .replace(/\/+$/, "")
    .replace(/\.git$/, "");

async function listSubmodules(dir: string): Promise<Submodule[]> {
  if (!existsSync(join(dir, ".gitmodules"))) return [];
  const listed = await gitSilent(dir, [
    "config",
    "-f",
    ".gitmodules",
    "--get-regexp",
    "^submodule\\..*\\.(path|url)$",
  ]);
  return parseSubmodules(listed);
}

interface LocalCopies {
  byPath: Map<string, string>;
  byRemote: Map<string, string>;
}

async function findLocalCopies(repo: string, rel = "", found?: LocalCopies): Promise<LocalCopies> {
  const copies = found ?? { byPath: new Map(), byRemote: new Map() };
  for (const submodule of await listSubmodules(join(repo, rel))) {
    const path = join(rel, submodule.path);
    if (!existsSync(join(repo, path, ".git"))) continue;
    copies.byPath.set(path, join(repo, path));
    if (submodule.url && !copies.byRemote.has(sameRemote(submodule.url))) {
      copies.byRemote.set(sameRemote(submodule.url), join(repo, path));
    }
    await findLocalCopies(repo, path, copies);
  }
  return copies;
}

async function cloneFromLocalCopy(dir: string, submodule: Submodule, local: string) {
  await git(dir, ["submodule", "init", "--", submodule.path]);
  try {
    await git(dir, [
      "-c",
      "protocol.file.allow=always",
      "-c",
      `submodule.${submodule.name}.url=${local}`,
      "submodule",
      "update",
      "--",
      submodule.path,
    ]);
  } finally {
    const cloned = join(dir, submodule.path);
    if (submodule.url && existsSync(join(cloned, ".git"))) {
      await gitSilent(cloned, ["remote", "set-url", "origin", submodule.url]);
    }
  }
}

async function checkOutSubmodules(
  worktree: string,
  rel: string,
  copies: LocalCopies,
  failed: string[],
): Promise<void> {
  const dir = join(worktree, rel);
  for (const submodule of await listSubmodules(dir)) {
    const path = join(rel, submodule.path);
    const local = copies.byPath.get(path) ?? copies.byRemote.get(sameRemote(submodule.url ?? ""));
    try {
      const fromLocal = local
        ? await cloneFromLocalCopy(dir, submodule, local).then(
            () => true,
            () => false,
          )
        : false;
      if (!fromLocal) await git(dir, ["submodule", "update", "--init", "--", submodule.path]);
      await checkOutSubmodules(worktree, path, copies, failed);
    } catch {
      failed.push(path);
    }
  }
}

// `git worktree add` leaves submodules empty. Cloning each from a local copy of the same remote
// (nested ones too) skips GitHub; origin then points back at the real remote for fetch and push.
export async function initSubmodules(repo: string, worktree: string): Promise<void> {
  const failed: string[] = [];
  await checkOutSubmodules(worktree, "", await findLocalCopies(repo), failed);
  if (failed.length > 0) throw new Error(`Couldn't check out ${failed.join(", ")}`);
}

export async function removeWorktree(repo: string, path: string): Promise<void> {
  await gitSilent(repo, ["worktree", "remove", path, "--force"]);
  await gitSilent(repo, ["worktree", "prune"]);
}

export async function deleteBranch(repo: string, branch: string): Promise<void> {
  await gitSilent(repo, ["branch", "-D", branch]);
}

export interface WorktreeEntry {
  path: string;
  type: "file" | "folder";
}

const FOLDER_CHUNK = 5000;
const UNWATCHED_LIST_KEPT_MS = 2000;

const yieldToEventLoop = () => new Promise<void>((resolve) => setImmediate(resolve));

async function readWorktreeEntries(repo: string): Promise<WorktreeEntry[]> {
  if (!(await isGitRepo(repo))) return readFolderEntries(repo);
  const files = await listPaths(repo, [
    "-c",
    "core.quotepath=false",
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
  ]);
  const folders = new Set<string>();
  for (let index = 0; index < files.length; index++) {
    if (index > 0 && index % FOLDER_CHUNK === 0) await yieldToEventLoop();
    const file = files[index];
    let slash = file.lastIndexOf("/");
    while (slash > 0) {
      const folder = file.slice(0, slash);
      if (folders.has(folder)) break;
      folders.add(folder);
      slash = folder.lastIndexOf("/");
    }
  }

  const entries: WorktreeEntry[] = [];
  for (const folder of folders) entries.push({ path: folder, type: "folder" });
  for (const file of files) entries.push({ path: file, type: "file" });
  return entries;
}

interface FileList {
  version: number | undefined;
  entries: Promise<WorktreeEntry[]>;
}

const fileLists = new Map<string, FileList>();

// Kept while the worktree's watcher reports no file event since the listing started.
export function listWorktreeFiles(repo: string): Promise<WorktreeEntry[]> {
  const version = worktreeVersion(repo);
  const known = fileLists.get(repo);
  if (known && known.version === version) return known.entries;
  for (const [path, list] of fileLists) {
    if (list.version !== undefined && list.version !== worktreeVersion(path))
      fileLists.delete(path);
  }

  const entries = runJob({
    key: `files\0${repo}`,
    kind: "awaited",
    tier: () => "focused",
    run: () => readWorktreeEntries(repo),
  });
  const list: FileList = { version, entries };
  fileLists.set(repo, list);
  if (version === undefined) {
    const forget = () =>
      setTimeout(() => {
        if (fileLists.get(repo) === list) fileLists.delete(repo);
      }, UNWATCHED_LIST_KEPT_MS);
    list.entries.then(forget, forget);
  }
  return list.entries;
}

export interface WorktreeDiffOptions {
  baseBranch?: string;
  ignoreWhitespace?: boolean;
}

export interface WorktreePatch {
  patch: string;
  tooLarge: boolean;
}

// Anything bigger is almost always a build artifact that escaped .gitignore,
// and rendering it would stall the viewer for no benefit.
const MAX_UNTRACKED_BYTES = 2 * 1024 * 1024;
// A stray package store (22k files in .pnpm-store) once kept Nex at 100% CPU: past these,
// the worktree is too large to count and the breaker holds that answer.
const MAX_UNTRACKED_FILES = 200;
const UNTRACKED_BUDGET_BYTES = 16 * 1024 * 1024;
const UNTRACKED_CONCURRENCY = 8;

async function pushedBase(worktreePath: string): Promise<string> {
  const branch = await gitSilent(worktreePath, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const remote = branch && branch !== "HEAD" ? [`origin/${branch}`] : [];
  for (const ref of [...remote, "@{upstream}"]) {
    const mergeBase = await gitSilent(worktreePath, ["merge-base", ref, "HEAD"]);
    if (mergeBase) return mergeBase;
  }
  return "";
}

// What isn't pushed yet: from the branch on origin when it was pushed, else from where it left
// the base branch, so unpushed commits count as well as uncommitted work.
async function resolveDiffBase(worktreePath: string, baseBranch?: string): Promise<string> {
  const pushed = await pushedBase(worktreePath);
  if (pushed) return pushed;
  if (!baseBranch) return "HEAD";
  for (const ref of [`origin/${baseBranch}`, baseBranch]) {
    const mergeBase = await gitSilent(worktreePath, ["merge-base", ref, "HEAD"]);
    if (mergeBase) return mergeBase;
  }
  return "HEAD";
}

// A detached submodule already on origin has nothing unpushed; otherwise it counts from where it
// left origin's default branch, never from the range its gitlink moved across.
async function submoduleBase(dir: string): Promise<string> {
  const pushed = await pushedBase(dir);
  if (pushed) return pushed;
  const unpushed = await gitSilent(dir, ["rev-list", "-n1", "HEAD", "--not", "--remotes=origin"]);
  if (!unpushed) return "HEAD";
  return (await gitSilent(dir, ["merge-base", "refs/remotes/origin/HEAD", "HEAD"])) || "HEAD";
}

interface RepoAt {
  dir: string;
  prefix: string;
}

interface DiffRepo extends RepoAt {
  base: string;
  expanded: string[];
}

async function initializedSubmodules(dir: string): Promise<string[]> {
  return (await listSubmodules(dir))
    .map((submodule) => submodule.path)
    .filter((path) => existsSync(join(dir, path, ".git")));
}

// A submodule with work of its own is diffed in its own repo, under its path, instead of as the
// parent's one gitlink line.
async function diffRepos(dir: string, prefix: string, base: string): Promise<DiffRepo[]> {
  const submodules = await initializedSubmodules(dir);
  const expanded =
    submodules.length === 0
      ? []
      : await listPaths(dir, [
          "-c",
          "core.quotepath=false",
          "diff",
          "--name-only",
          "-z",
          "--ignore-submodules=none",
          base,
          "--",
          ...submodules.map((path) => `:(literal)${path}`),
        ]);
  const nested = await Promise.all(
    expanded.map(async (path) => {
      const submodule = join(dir, path);
      return diffRepos(submodule, `${prefix}${path}/`, await submoduleBase(submodule));
    }),
  );
  return [{ dir, prefix, base, expanded }, ...nested.flat()];
}

async function worktreeRepos(worktreePath: string, baseBranch?: string): Promise<DiffRepo[]> {
  return diffRepos(worktreePath, "", await resolveDiffBase(worktreePath, baseBranch));
}

const outsideExpanded = (repo: DiffRepo) =>
  repo.expanded.length === 0
    ? []
    : ["--", ...repo.expanded.map((path) => `:(exclude,literal)${path}`)];

async function owningRepo(worktreePath: string, path: string): Promise<RepoAt> {
  const owner: RepoAt = { dir: worktreePath, prefix: "" };
  for (;;) {
    const inner = path.slice(owner.prefix.length);
    const submodule = innermostSubmodule(inner, await initializedSubmodules(owner.dir));
    if (!submodule) return owner;
    owner.dir = join(owner.dir, submodule);
    owner.prefix = `${owner.prefix}${submodule}/`;
  }
}

function untrackedPaths(worktreePath: string): Promise<string[]> {
  return listPaths(worktreePath, [
    "-c",
    "core.quotepath=false",
    "ls-files",
    "--others",
    "--exclude-standard",
    "-z",
  ]);
}

async function repoPaths(repos: DiffRepo[], list: (repo: DiffRepo) => Promise<string[]>) {
  const lists = await Promise.all(
    repos.map(async (repo) => (await list(repo)).map((path) => repo.prefix + path)),
  );
  return lists.flat();
}

const changedPaths = (repo: DiffRepo) =>
  listPaths(repo.dir, [
    "-c",
    "core.quotepath=false",
    "diff",
    "--name-only",
    "-z",
    repo.base,
    ...outsideExpanded(repo),
  ]);

interface UntrackedEntry {
  path: string;
  size: number;
  link: boolean;
  executable: boolean;
}

interface UntrackedPick {
  entries: UntrackedEntry[];
  tooLarge: boolean;
}

async function untrackedEntry(worktreePath: string, path: string): Promise<UntrackedEntry | null> {
  try {
    const info = await lstat(join(worktreePath, path));
    if (!info.isFile() && !info.isSymbolicLink()) return null;
    return {
      path,
      size: info.size,
      link: info.isSymbolicLink(),
      executable: (info.mode & 0o100) !== 0,
    };
  } catch {
    return null;
  }
}

// A path staged as deleted and then recreated shows up in both passes; the
// renderer keys files by path, so it has to appear exactly once.
async function pickUntracked(
  worktreePath: string,
  untracked: string[],
  changed: ReadonlySet<string>,
): Promise<UntrackedPick> {
  const outside = untracked.filter((file) => !changed.has(file));
  const entries = await mapWithConcurrency(
    outside.slice(0, MAX_UNTRACKED_FILES),
    UNTRACKED_CONCURRENCY,
    (file) => untrackedEntry(worktreePath, file),
  );
  let budget = UNTRACKED_BUDGET_BYTES;
  const picked: UntrackedEntry[] = [];
  for (const entry of entries) {
    if (!entry || entry.size > MAX_UNTRACKED_BYTES) continue;
    if (entry.size > budget) return { entries: picked, tooLarge: true };
    budget -= entry.size;
    picked.push(entry);
  }
  return { entries: picked, tooLarge: outside.length > MAX_UNTRACKED_FILES };
}

async function readUntracked(
  worktreePath: string,
  entry: UntrackedEntry,
): Promise<UntrackedFile | null> {
  const path = join(worktreePath, entry.path);
  try {
    if (entry.link) return { kind: "link", target: await readlink(path) };
    return { kind: "file", content: await readFile(path), executable: entry.executable };
  } catch {
    return null;
  }
}

async function untrackedFilePatch(worktreePath: string, entry: UntrackedEntry): Promise<string> {
  if (gitQuotes(entry.path)) {
    return gitDiffRaw(worktreePath, [
      "-c",
      "core.quotepath=false",
      "diff",
      "--no-index",
      "--",
      "/dev/null",
      entry.path,
    ]);
  }
  const file = await readUntracked(worktreePath, entry);
  return file ? untrackedPatch(entry.path, file) : "";
}

const diffKey = (worktreePath: string, options: WorktreeDiffOptions) =>
  `diff\0${worktreePath}\0${options.baseBranch ?? ""}\0${options.ignoreWhitespace ? "w" : ""}`;

// One patch covering commits, staged, unstaged and untracked work. The renderer
// parses it once to derive both the file list and the rendered diff.
export function getWorktreePatch(
  worktreePath: string,
  options: WorktreeDiffOptions = {},
  tier: () => JobTier = () => worktreeTier(worktreePath),
): Promise<WorktreePatch> {
  return runJob({
    key: diffKey(worktreePath, options),
    kind: "awaited",
    tier,
    run: () => buildWorktreePatch(worktreePath, options),
  });
}

export async function getWorktreeDiff(
  worktreePath: string,
  options: WorktreeDiffOptions = {},
): Promise<string> {
  return (await getWorktreePatch(worktreePath, options, () => "visible")).patch;
}

async function trackedPatch(repo: DiffRepo, whitespace: string[]): Promise<string> {
  const patch = await gitDiffRaw(repo.dir, [
    "-c",
    "core.quotepath=false",
    "diff",
    "--submodule=short",
    `--src-prefix=a/${repo.prefix}`,
    `--dst-prefix=b/${repo.prefix}`,
    ...whitespace,
    repo.base,
    ...outsideExpanded(repo),
  ]);
  return repo.prefix ? prefixMovedPaths(patch, repo.prefix) : patch;
}

async function buildWorktreePatch(
  worktreePath: string,
  options: WorktreeDiffOptions,
): Promise<WorktreePatch> {
  const repos = await worktreeRepos(worktreePath, options.baseBranch);
  const whitespace = options.ignoreWhitespace ? ["-w"] : [];

  const [tracked, untracked] = await Promise.all([
    Promise.all(repos.map((repo) => trackedPatch(repo, whitespace))),
    repoPaths(repos, (repo) => untrackedPaths(repo.dir)),
  ]);
  const changed = new Set(untracked.length === 0 ? [] : await repoPaths(repos, changedPaths));
  const { entries, tooLarge } = await pickUntracked(worktreePath, untracked, changed);
  const patches = await mapWithConcurrency(entries, UNTRACKED_CONCURRENCY, (entry) =>
    untrackedFilePatch(worktreePath, entry),
  );

  let patch = "";
  for (const part of [...tracked, ...patches]) {
    if (!part) continue;
    if (patch && !patch.endsWith("\n")) patch += "\n";
    patch += part;
  }
  return { patch, tooLarge };
}

// The same files and counts as `getWorktreePatch`, without building the patch: what cards show.
export function getWorktreeTotals(
  worktreePath: string,
  options: Pick<WorktreeDiffOptions, "baseBranch"> = {},
  tier: () => JobTier = () => worktreeTier(worktreePath),
): Promise<WorktreeTotals> {
  return runJob({
    key: `totals\0${worktreePath}\0${options.baseBranch ?? ""}`,
    kind: "awaited",
    tier,
    run: () => buildWorktreeTotals(worktreePath, options.baseBranch),
    tooLarge: (totals) => totals.tooLarge,
    askAgain: () => nudgeWorktree(worktreePath),
  });
}

async function untrackedTotals(
  worktreePath: string,
  entry: UntrackedEntry,
): Promise<WorktreeFileTotals | null> {
  const file = await readUntracked(worktreePath, entry);
  if (!file) return null;
  const added = file.kind === "link" ? 1 : countAddedLines(file.content);
  return { path: entry.path, status: "A", added, removed: 0 };
}

async function trackedTotals(repo: DiffRepo): Promise<WorktreeFileTotals[]> {
  const numstat = await gitDiffRaw(repo.dir, [
    "-c",
    "core.quotepath=false",
    "diff",
    "--raw",
    "--numstat",
    "-z",
    repo.base,
    ...outsideExpanded(repo),
  ]);
  return parseRawNumstat(numstat).map((file) => ({ ...file, path: repo.prefix + file.path }));
}

async function buildWorktreeTotals(
  worktreePath: string,
  baseBranch?: string,
): Promise<WorktreeTotals> {
  const repos = await worktreeRepos(worktreePath, baseBranch);
  const [numstats, untracked] = await Promise.all([
    Promise.all(repos.map(trackedTotals)),
    repoPaths(repos, (repo) => untrackedPaths(repo.dir)),
  ]);
  const tracked = numstats.flat();
  const { entries, tooLarge } = await pickUntracked(
    worktreePath,
    untracked,
    new Set(tracked.map((file) => file.path)),
  );
  const added = await mapWithConcurrency(entries, UNTRACKED_CONCURRENCY, (entry) =>
    untrackedTotals(worktreePath, entry),
  );
  return sumTotals([...tracked, ...added.filter((file) => file !== null)], tooLarge);
}

export interface WorktreeFileVersionsInput {
  worktreePath: string;
  path: string;
  prevPath?: string;
  baseBranch?: string;
}

export interface WorktreeFileVersions {
  oldContents: string | null;
  newContents: string | null;
}

/**
 * Reads both sides of a file in full so the viewer can expand the unchanged
 * context around a hunk, which a patch alone does not carry.
 */
export async function readWorktreeFileVersions(
  input: WorktreeFileVersionsInput,
): Promise<WorktreeFileVersions> {
  const { worktreePath, path, prevPath, baseBranch } = input;
  const owner = await owningRepo(worktreePath, path);
  const base = owner.prefix
    ? await submoduleBase(owner.dir)
    : await resolveDiffBase(worktreePath, baseBranch);
  const oldPath = (prevPath ?? path).slice(owner.prefix.length);

  const oldContents = await gitReadRaw(owner.dir, ["show", `${base}:${oldPath}`]);

  let newContents: string | null = null;
  try {
    newContents = readFileSync(join(worktreePath, path), "utf-8");
  } catch {
    newContents = null;
  }

  return { oldContents, newContents };
}

// Only uncommitted work is discarded: commits already made in the worktree are
// left alone, so this can never throw away more than the tree shows as pending.
export async function discardWorktreeFileChanges(
  worktreePath: string,
  path: string,
  prevPath?: string,
): Promise<void> {
  const owner = await owningRepo(worktreePath, path);
  const paths = (prevPath && prevPath !== path ? [path, prevPath] : [path]).map((target) =>
    target.slice(owner.prefix.length),
  );

  for (const target of paths) {
    const existsInHead = await gitOk(owner.dir, ["cat-file", "-e", `HEAD:${target}`]);
    if (existsInHead) {
      await gitSilent(owner.dir, [
        "restore",
        "--staged",
        "--worktree",
        "--source=HEAD",
        "--",
        target,
      ]);
      continue;
    }

    await gitSilent(owner.dir, ["rm", "-f", "--cached", "--ignore-unmatch", "--", target]);
    try {
      rmSync(join(owner.dir, target), { force: true });
    } catch {
      /* already gone */
    }
  }
}

export function setupGitExclude(repo: string): void {
  const gitDir = join(repo, ".git");
  let realGitDir = gitDir;

  try {
    const content = readFileSync(gitDir, "utf-8");
    const target = content.trim().replace("gitdir: ", "");
    if (target) realGitDir = join(repo, target);
  } catch {
    // .git is a directory, not a file — use as-is
  }

  const excludeDir = join(realGitDir, "info");
  mkdirSync(excludeDir, { recursive: true });

  const excludePath = join(excludeDir, "exclude");
  let existing = "";
  try {
    existing = readFileSync(excludePath, "utf-8");
  } catch {
    /* empty */
  }
  const lines = existing.split("\n");

  const patterns = [".worktrees", "TASK_NOTES.md", "SHARED_CONTEXT.md", COMPOSE_OVERRIDE];
  const additions = patterns.filter((p) => !lines.some((l) => l.trim() === p));

  if (additions.length > 0) {
    appendFileSync(excludePath, additions.join("\n") + "\n");
  }
}
