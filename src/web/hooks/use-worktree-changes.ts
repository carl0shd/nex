import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ChangedFile } from "@/components/changes/diff-file";
import { parseWorktreePatch } from "@/lib/worktree-changes";
import { useAttentionStore } from "@/stores/attention.store";
import type { WorktreeTotals } from "@native/git/diff-totals";

interface WorktreeChanges {
  files: ChangedFile[];
  totals: WorktreeTotals;
  patch: string | null;
  patchReady: boolean;
  loading: boolean;
  again: boolean;
  watchers: number;
  patchWatchers: number;
  unwatch: (() => void) | null;
  listeners: Set<() => void>;
}

const NO_FILES: ChangedFile[] = [];
const NO_TOTALS: WorktreeTotals = { added: 0, removed: 0, files: [], tooLarge: false };
const IDLE_KEPT = 24;
const cache = new Map<string, WorktreeChanges>();

const keyOf = (worktreePath: string, baseBranch: string) => `${worktreePath}\u0000${baseBranch}`;

const inUse = (changes: WorktreeChanges) =>
  changes.watchers > 0 || changes.listeners.size > 0 || changes.loading;

function evictIdle() {
  const idle = [...cache].filter(([, changes]) => !inUse(changes));
  for (const [key] of idle.slice(0, Math.max(0, idle.length - IDLE_KEPT))) cache.delete(key);
}

function changesFor(key: string): WorktreeChanges {
  const known = cache.get(key);
  const changes = known ?? {
    files: NO_FILES,
    totals: NO_TOTALS,
    patch: null,
    patchReady: false,
    loading: false,
    again: false,
    watchers: 0,
    patchWatchers: 0,
    unwatch: null,
    listeners: new Set(),
  };
  cache.delete(key);
  cache.set(key, changes);
  if (!known) evictIdle();
  return changes;
}

function totalsOf(files: readonly ChangedFile[], tooLarge: boolean): WorktreeTotals {
  return {
    added: files.reduce((sum, file) => sum + file.added, 0),
    removed: files.reduce((sum, file) => sum + file.removed, 0),
    files: files.map(({ path, status, added, removed }) => ({ path, status, added, removed })),
    tooLarge,
  };
}

function sameTotals(a: WorktreeTotals, b: WorktreeTotals): boolean {
  return (
    a.tooLarge === b.tooLarge &&
    a.added === b.added &&
    a.removed === b.removed &&
    a.files.length === b.files.length &&
    a.files.every((file, index) => {
      const other = b.files[index];
      return (
        file.path === other.path &&
        file.status === other.status &&
        file.added === other.added &&
        file.removed === other.removed
      );
    })
  );
}

function setTotals(changes: WorktreeChanges, next: WorktreeTotals): boolean {
  if (sameTotals(changes.totals, next)) return false;
  changes.totals = next;
  return true;
}

async function loadPatch(worktreePath: string, baseBranch: string, changes: WorktreeChanges) {
  const { patch, tooLarge, omitted } = await window.api.getWorktreeDiff(worktreePath, {
    baseBranch: baseBranch || undefined,
  });
  if (patch === changes.patch && tooLarge === changes.totals.tooLarge) return false;
  changes.patch = changes.patchWatchers > 0 ? patch : null;
  const previous = changes.files;
  const next = parseWorktreePatch(patch, previous, omitted);
  const sameFiles =
    next.length === previous.length && next.every((file, index) => file === previous[index]);
  if (!sameFiles) changes.files = next;
  const totalsChanged = setTotals(changes, totalsOf(changes.files, tooLarge));
  return !sameFiles || totalsChanged;
}

async function loadTotals(worktreePath: string, baseBranch: string, changes: WorktreeChanges) {
  const totals = await window.api.getWorktreeTotals(worktreePath, {
    baseBranch: baseBranch || undefined,
  });
  return setTotals(changes, totals);
}

function reload(worktreePath: string, baseBranch: string, changes: WorktreeChanges) {
  if (changes.loading) {
    changes.again = true;
    return;
  }
  changes.loading = true;
  const forPatch = changes.patchWatchers > 0;
  void (forPatch ? loadPatch : loadTotals)(worktreePath, baseBranch, changes)
    .catch(() => false)
    .then((changed) => {
      const nowReady = forPatch && changes.patchWatchers > 0 && !changes.patchReady;
      if (nowReady) changes.patchReady = true;
      if (changed || nowReady) for (const listener of changes.listeners) listener();
    })
    .finally(() => {
      changes.loading = false;
      if (!changes.again) return;
      changes.again = false;
      if (changes.watchers > 0) reload(worktreePath, baseBranch, changes);
    });
}

function watchChanges(worktreePath: string, baseBranch: string, wantsPatch: boolean): () => void {
  const changes = changesFor(keyOf(worktreePath, baseBranch));
  const first = changes.watchers === 0;
  changes.watchers++;
  if (wantsPatch) changes.patchWatchers++;
  changes.unwatch ??= window.api.watchWorktree(worktreePath, () =>
    reload(worktreePath, baseBranch, changes),
  );
  if (first || (wantsPatch && changes.patchWatchers === 1)) {
    reload(worktreePath, baseBranch, changes);
  }
  return () => {
    changes.watchers--;
    if (wantsPatch) changes.patchWatchers--;
    if (changes.patchWatchers === 0) {
      changes.patch = null;
      changes.patchReady = false;
    }
    if (changes.watchers > 0) return;
    changes.unwatch?.();
    changes.unwatch = null;
  };
}

function useWorktreeSnapshot<T>(
  worktreePath: string,
  baseBranch: string,
  live: boolean,
  wantsPatch: boolean,
  select: (changes: WorktreeChanges | undefined) => T,
): T {
  const windowVisible = useAttentionStore((s) => s.windowVisible);
  const key = worktreePath ? keyOf(worktreePath, baseBranch) : "";
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!key) return () => {};
      const changes = changesFor(key);
      changes.listeners.add(listener);
      return () => {
        changes.listeners.delete(listener);
      };
    },
    [key],
  );
  const value = useSyncExternalStore(subscribe, () => select(key ? cache.get(key) : undefined));
  const watching = Boolean(worktreePath) && live && windowVisible;

  useEffect(() => {
    if (!watching) return;
    return watchChanges(worktreePath, baseBranch, wantsPatch);
  }, [watching, worktreePath, baseBranch, wantsPatch]);

  return value;
}

const selectFiles = (changes: WorktreeChanges | undefined) => changes?.files ?? NO_FILES;
const selectTotals = (changes: WorktreeChanges | undefined) => changes?.totals ?? NO_TOTALS;
const selectPatchReady = (changes: WorktreeChanges | undefined) => changes?.patchReady ?? false;
const selectTooLarge = (changes: WorktreeChanges | undefined) => changes?.totals.tooLarge ?? false;

export function useWorktreeChanges(
  worktreePath: string,
  baseBranch: string,
  live = true,
): ChangedFile[] {
  return useWorktreeSnapshot(worktreePath, baseBranch, live, true, selectFiles);
}

export function useWorktreeTotals(
  worktreePath: string,
  baseBranch: string,
  live = true,
): WorktreeTotals {
  return useWorktreeSnapshot(worktreePath, baseBranch, live, false, selectTotals);
}

export function useWorktreePatchReady(worktreePath: string, baseBranch: string): boolean {
  return useWorktreeSnapshot(worktreePath, baseBranch, false, false, selectPatchReady);
}

export function useWorktreeTooLarge(worktreePath: string, baseBranch: string): boolean {
  return useWorktreeSnapshot(worktreePath, baseBranch, false, false, selectTooLarge);
}
