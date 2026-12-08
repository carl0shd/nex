import { useAppHotkey } from "@/hooks/use-app-hotkey";
import { isTypingText } from "@/lib/typing";
import { useAgentDialogStore } from "@/stores/agent-dialog.store";
import { useCommandPaletteStore } from "@/stores/command-palette.store";
import { useNewTaskStore } from "@/stores/new-task.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

export const OPEN_OVERLAY =
  "[role='dialog'], [role='menu'], [aria-modal='true'], [role='listbox']:not([data-glide-menu])";

export function useFocusHotkey(): void {
  const newTaskOpen = useNewTaskStore((s) => s.open);
  const paletteOpen = useCommandPaletteStore((s) => s.open);
  const agentDialogOpen = useAgentDialogStore((s) => s.open);
  useAppHotkey(
    "focus",
    () => {
      const active = document.activeElement;
      const inComposer = active instanceof Element && active.closest("[data-composer-editor]");
      if (document.querySelector(OPEN_OVERLAY) || (isTypingText(active) && !inComposer)) return;
      const { activeTaskId, focusedTaskId, openFocus, closeFocus } = useWorkspaceStore.getState();
      if (focusedTaskId) closeFocus();
      else if (activeTaskId) openFocus(activeTaskId);
    },
    !newTaskOpen && !paletteOpen && !agentDialogOpen,
  );
}
