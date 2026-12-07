import type { PtyMark } from "@native/pty/scrollback";

const MAX_ENTRIES = 50;

export interface TerminalSnapshot {
  screen: string;
  mark: PtyMark;
}

const snapshots = new Map<string, TerminalSnapshot>();

export function forgetTerminalSnapshot(id: string): void {
  snapshots.delete(id);
}

export function keepTerminalSnapshot(id: string, screen: string, mark: PtyMark): void {
  snapshots.delete(id);
  snapshots.set(id, { screen, mark });
  if (snapshots.size > MAX_ENTRIES) {
    const oldest = snapshots.keys().next().value;
    if (oldest !== undefined) snapshots.delete(oldest);
  }
}

export function takeTerminalSnapshot(id: string): TerminalSnapshot | null {
  const entry = snapshots.get(id);
  snapshots.delete(id);
  return entry ?? null;
}
