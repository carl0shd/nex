import type { TaskView } from "@/components/task/task-tab-bar";
import type { DockTab } from "@/lib/dock";
import type { HomeView } from "@/stores/workspace.store";
import type { NexView } from "@native/nex-mcp/types";

export interface ViewingState {
  homeView: HomeView;
  activeTaskId: string | null;
  focusedTaskId: string | null;
}

export function isViewing(sessionId: string, state: ViewingState): boolean {
  if (state.focusedTaskId) return state.focusedTaskId === sessionId;
  return state.homeView === "tasks" && state.activeTaskId === sessionId;
}

const CARD_VIEWS: Partial<Record<NexView, TaskView>> = {
  agent: "agent",
  changes: "changes",
  notes: "notes",
  shell: "shell",
};

export interface QuietPlacement {
  card: TaskView | null;
  dock: DockTab | null;
}

export function quietPlacement(view: NexView): QuietPlacement {
  return { card: CARD_VIEWS[view] ?? null, dock: view === "agent" ? null : view };
}
