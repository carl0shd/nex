import { useAppHotkey } from "@/hooks/use-app-hotkey";
import { useAgentDialogStore } from "@/stores/agent-dialog.store";
import { useCommandPaletteStore } from "@/stores/command-palette.store";
import { useNewTaskStore } from "@/stores/new-task.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

export const OPEN_OVERLAY = "[role='dialog'], [role='menu'], [aria-modal='true']";

export function useFocusHotkey(): void {
  const newTaskOpen = useNewTaskStore((s) => s.open);
  const paletteOpen = useCommandPaletteStore((s) => s.open);
  const agentDialogOpen = useAgentDialogStore((s) => s.open);
  useAppHotkey(
    "focus",
    () => {
      if (document.querySelector(OPEN_OVERLAY)) return;
      const { activeTaskId, focusedTaskId, openFocus, closeFocus } = useWorkspaceStore.getState();
      if (focusedTaskId) closeFocus();
      else if (activeTaskId) openFocus(activeTaskId);
    },
    !newTaskOpen && !paletteOpen && !agentDialogOpen,
  );
}
