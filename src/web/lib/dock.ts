import type { SessionKind } from "@native/db/types";

export type DockTab = "changes" | "files" | "browser" | "shell" | "notes";

export interface DockState {
  open: boolean;
  tab: DockTab;
  expanded: boolean;
}

export const DEFAULT_DOCK: DockState = { open: true, tab: "changes", expanded: false };

export function dockTabsFor(kind: SessionKind, hasFiles = false): DockTab[] {
  if (kind === "chat") return ["files", "browser", "shell", "notes"];
  if (kind === "folder") return ["browser", "shell", "notes"];
  return hasFiles
    ? ["changes", "files", "browser", "shell", "notes"]
    : ["changes", "browser", "shell", "notes"];
}

export function dockTab(kind: SessionKind, tab: DockTab, hasFiles = false): DockTab {
  const tabs = dockTabsFor(kind, hasFiles);
  if (tabs.includes(tab)) return tab;
  const swapped = tab === "changes" ? "files" : tab === "files" ? "changes" : tab;
  return tabs.includes(swapped) ? swapped : (tabs[0] ?? tab);
}

export function dockFor(
  kind: SessionKind,
  state: DockState | undefined,
  hasFiles = false,
): DockState {
  const dock = state ?? DEFAULT_DOCK;
  return { ...dock, tab: dockTab(kind, dock.tab, hasFiles) };
}
