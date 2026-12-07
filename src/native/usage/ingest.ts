import { existsSync, watch, type FSWatcher } from "fs";
import { join } from "path";
import * as agentAccountRepo from "@native/db/repositories/agent-account.repo";
import * as usageRepo from "@native/db/repositories/usage.repo";
import type { ScanState } from "@native/db/repositories/usage.repo";
import { runJob } from "@native/jobs/jobs";
import { windowTier } from "@native/jobs/tiers";
import { defaultConfigDir } from "@native/usage/credentials";
import { fullScanDue, transcriptChange, type TranscriptChange } from "@native/usage/scan-plan";
import { listTranscriptFiles, scanTranscript } from "@native/usage/transcript";

const REFRESH_WINDOW_MS = 60_000;

interface ScanTarget {
  accountId: string | null;
  configDir: string;
}

function scanTargets(): ScanTarget[] {
  const seen = new Map<string, ScanTarget>();

  for (const account of agentAccountRepo.getAll()) {
    if (!account.configDir || seen.has(account.configDir)) continue;
    seen.set(account.configDir, { accountId: account.id, configDir: account.configDir });
  }

  const fallback = defaultConfigDir();
  if (!seen.has(fallback)) seen.set(fallback, { accountId: null, configDir: fallback });

  return [...seen.values()];
}

function scanFile(file: string, target: ScanTarget, state: ScanState | null): number {
  const scan = scanTranscript(file, state?.byteOffset ?? 0);
  const inserted =
    scan.records.length > 0 ? usageRepo.insertMany(scan.records, target.accountId) : 0;
  if (!state || state.byteOffset !== scan.offset || state.size !== scan.size) {
    usageRepo.setScanState(file, target.accountId, scan.size, scan.offset);
  }
  return inserted;
}

let lastFullScanAt = 0;

export function scanAllTranscripts(): number {
  const states = usageRepo.getAllScanStates();
  const seen = new Set<string>();
  let inserted = 0;

  for (const target of scanTargets()) {
    for (const file of listTranscriptFiles(target.configDir)) {
      seen.add(file);
      inserted += scanFile(file, target, states.get(file) ?? null);
    }
  }

  usageRepo.pruneScanState(states.keys(), seen);
  lastFullScanAt = Date.now();
  return inserted;
}

function scanChanged(changed: ReadonlyMap<string, string>): number {
  const targets = new Map(scanTargets().map((target) => [target.configDir, target]));
  let inserted = 0;
  for (const [file, configDir] of changed) {
    const target = targets.get(configDir);
    if (!target || !existsSync(file)) continue;
    inserted += scanFile(file, target, usageRepo.getScanState(file));
  }
  return inserted;
}

interface TranscriptWatch {
  watchers: Map<string, FSWatcher>;
  listeners: Set<() => void>;
  timer: NodeJS.Timeout | null;
  changed: Map<string, string>;
  unknown: boolean;
}

let active: TranscriptWatch | null = null;

const scanJob = (run: () => void) =>
  runJob({ key: "usage:scan", kind: "refresh", tier: windowTier, run: async () => run() });

export function scanTranscriptsSoon(): void {
  void scanJob(scanAllTranscripts).catch(() => {});
}

function flush(entry: TranscriptWatch): void {
  void scanJob(() => scanPending(entry)).catch(() => {});
}

function scanPending(entry: TranscriptWatch): void {
  const changed = entry.changed;
  const unknown = entry.unknown;
  entry.changed = new Map();
  entry.unknown = false;
  const attached = attachWatchers(entry);
  const full = unknown || attached || fullScanDue(lastFullScanAt, Date.now());
  const inserted = full ? scanAllTranscripts() : scanChanged(changed);
  if (inserted === 0) return;
  for (const listener of entry.listeners) listener();
}

// Throttled, not debounced: an agent writes continuously while it streams, so
// resetting the timer on each change would postpone the flush indefinitely.
function notify(entry: TranscriptWatch, change: TranscriptChange, configDir: string): void {
  if (!change) return;
  if (change.kind === "unknown") entry.unknown = true;
  else entry.changed.set(change.path, configDir);
  if (entry.timer) return;
  entry.timer = setTimeout(() => {
    entry.timer = null;
    flush(entry);
  }, REFRESH_WINDOW_MS);
}

function attachWatchers(entry: TranscriptWatch): boolean {
  let attached = false;
  for (const { configDir } of scanTargets()) {
    if (entry.watchers.has(configDir)) continue;
    const root = join(configDir, "projects");
    try {
      const watcher = watch(root, { recursive: true, persistent: false }, (_event, filename) =>
        notify(
          entry,
          transcriptChange(root, typeof filename === "string" ? filename : null),
          configDir,
        ),
      );
      watcher.on("error", () => {
        watcher.close();
        if (entry.watchers.get(configDir) === watcher) entry.watchers.delete(configDir);
      });
      entry.watchers.set(configDir, watcher);
      attached = true;
    } catch {
      /* the config dir may not exist until the agent runs once */
    }
  }
  return attached;
}

export function watchTranscripts(onChange: () => void): () => void {
  if (!active) {
    active = {
      watchers: new Map(),
      listeners: new Set(),
      timer: null,
      changed: new Map(),
      unknown: true,
    };
    attachWatchers(active);
  }

  const entry = active;
  entry.listeners.add(onChange);

  return () => {
    entry.listeners.delete(onChange);
    if (entry.listeners.size > 0 || active !== entry) return;

    active = null;
    if (entry.timer) clearTimeout(entry.timer);
    for (const watcher of entry.watchers.values()) watcher.close();
    entry.watchers.clear();
  };
}
