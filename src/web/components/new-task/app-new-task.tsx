import { useEffect } from "react";
import { NewTaskDialog } from "@/components/new-task/new-task-dialog";
import { useAppHotkey } from "@/hooks/use-app-hotkey";
import { useClaudeSessions } from "@/hooks/use-claude-sessions";
import { useNewTaskLauncher } from "@/hooks/use-new-task-launcher";
import { useStartWorkStep } from "@/hooks/use-start-work-step";
import { startWorkStepLabel } from "@/lib/start-work-step";
import { notifyCompact } from "@/lib/notify";
import { useAgentDialogStore } from "@/stores/agent-dialog.store";
import { useNewTaskStore, type NewTaskMode } from "@/stores/new-task.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

function NewTaskLoader({
  projectId,
  mode,
  savedAgentId,
  onClose,
}: {
  projectId: string | null;
  mode: NewTaskMode;
  savedAgentId: string | null;
  onClose: () => void;
}) {
  const launcher = useNewTaskLauncher(onClose);
  const startStep = useStartWorkStep(Boolean(launcher?.starting));
  const startProject =
    launcher?.projects.find((project) => project.id === projectId) ??
    (mode === "task" ? launcher?.projects[0] : undefined);
  // The chat pill sets the dialog's width, so it opens once that project's chats are known.
  const chats = useClaudeSessions(startProject?.id);
  if (!launcher || !chats) return null;
  return (
    <NewTaskDialog
      projects={launcher.projects}
      workspaces={launcher.workspaces}
      agents={launcher.agents}
      savedAgents={launcher.savedAgents}
      mode={mode}
      defaultProject={projectId ?? undefined}
      defaultSavedAgent={savedAgentId}
      models={launcher.models}
      defaults={launcher.defaults}
      starting={launcher.starting}
      startStep={startStep && startWorkStepLabel(startStep)}
      onStart={(draft) => void launcher.start(draft)}
      onNewAgent={(draft) => {
        onClose();
        useAgentDialogStore.getState().show(
          {
            workspaceId: draft.workspaceId,
            ...(draft.instructions && { instructions: draft.instructions }),
          },
          { backTo: draft.from },
        );
      }}
      onClose={onClose}
    />
  );
}

export function AppNewTask() {
  const open = useNewTaskStore((s) => s.open);
  const projectId = useNewTaskStore((s) => s.projectId);
  const mode = useNewTaskStore((s) => s.mode);
  const savedAgentId = useNewTaskStore((s) => s.savedAgentId);
  const show = useNewTaskStore((s) => s.show);
  const hide = useNewTaskStore((s) => s.hide);
  const hasWorkspace = useWorkspaceStore((s) => s.workspaces.some((item) => !item.archived));
  const hasProjects = useWorkspaceStore((s) =>
    s.projects.some((project) =>
      s.workspaces.some((workspace) => workspace.id === project.workspaceId && !workspace.archived),
    ),
  );
  const canOpen = mode === "chat" ? hasWorkspace : hasProjects;

  useEffect(() => {
    if (!open || canOpen) return;
    hide();
    notifyCompact({
      tone: "neutral",
      title: mode === "chat" ? "Add a workspace first" : "Add a project first",
    });
  }, [open, canOpen, mode, hide]);

  useAppHotkey("new-task", () => show());
  useAppHotkey("new-chat", () => show(undefined, { mode: "chat" }));

  return open && canOpen ? (
    <NewTaskLoader
      key={`${mode}:${projectId ?? "any"}:${savedAgentId ?? ""}`}
      projectId={projectId}
      mode={mode}
      savedAgentId={savedAgentId}
      onClose={hide}
    />
  ) : null;
}
