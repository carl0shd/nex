import type { SessionKind } from "@native/db/types";

export type DockTab = "changes" | "browser" | "shell" | "notes";

export interface DockState {
  open: boolean;
  tab: DockTab;
  expanded: boolean;
}

export const DEFAULT_DOCK: DockState = { open: true, tab: "changes", expanded: false };

export function dockTabsFor(kind: SessionKind): DockTab[] {
  return kind === "worktree"
    ? ["changes", "browser", "shell", "notes"]
    : ["browser", "shell", "notes"];
}

export function dockTab(kind: SessionKind, tab: DockTab): DockTab {
  const tabs = dockTabsFor(kind);
  return tabs.includes(tab) ? tab : (tabs[0] ?? tab);
}

export function dockFor(kind: SessionKind, state: DockState | undefined): DockState {
  const dock = state ?? DEFAULT_DOCK;
  return { ...dock, tab: dockTab(kind, dock.tab) };
}
