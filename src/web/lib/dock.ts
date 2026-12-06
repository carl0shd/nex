import type { SessionKind } from "@native/db/types";

export type DockTab = "changes" | "files" | "browser" | "shell" | "notes";

export interface DockState {
  open: boolean;
  tab: DockTab;
  expanded: boolean;
}

export const DEFAULT_DOCK: DockState = { open: true, tab: "changes", expanded: false };

export const dockTabsFor = (kind: SessionKind): DockTab[] =>
  kind === "chat"
    ? ["files", "browser", "shell", "notes"]
    : ["changes", "browser", "shell", "notes"];

export function dockTab(kind: SessionKind, tab: DockTab): DockTab {
  const tabs = dockTabsFor(kind);
  if (tabs.includes(tab)) return tab;
  const swapped = tab === "changes" ? "files" : tab === "files" ? "changes" : tab;
  return tabs.includes(swapped) ? swapped : (tabs[0] ?? tab);
}

export function dockFor(kind: SessionKind, state: DockState | undefined): DockState {
  const dock = state ?? DEFAULT_DOCK;
  return { ...dock, tab: dockTab(kind, dock.tab) };
}
