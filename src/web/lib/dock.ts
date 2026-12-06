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
