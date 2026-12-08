import { useEffect } from "react";
import { NewTaskDialog } from "@/components/new-task/new-task-dialog";
import { useAppHotkey } from "@/hooks/use-app-hotkey";
import { useClaudeSessions } from "@/hooks/use-claude-sessions";
import { useNewTaskLauncher } from "@/hooks/use-new-task-launcher";
import { notifyCompact } from "@/lib/notify";
import { useNewTaskStore, type NewTaskPlace } from "@/stores/new-task.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

function NewTaskLoader({
  projectId,
  place,
  savedAgentId,
  onClose,
}: {
  projectId: string | null;
  place: NewTaskPlace;
  savedAgentId: string | null;
  onClose: () => void;
}) {
  const launcher = useNewTaskLauncher(onClose);
  const given = launcher?.projects.some((project) => project.id === projectId) ? projectId : null;
  const startProject = given ?? (place === "project" ? (launcher?.recentProject ?? null) : null);
  // The chat pill sets the dialog's width, so it opens once that project's chats are known.
  const chats = useClaudeSessions(startProject ?? undefined);
  if (!launcher || !chats) return null;
  return (
    <NewTaskDialog
      projects={launcher.projects}
      workspaces={launcher.workspaces}
      agents={launcher.agents}
      savedAgents={launcher.savedAgents}
      defaultProject={startProject}
      defaultSavedAgent={savedAgentId}
      models={launcher.models}
      defaults={launcher.defaults}
      starting={launcher.starting}
      onStart={(draft) => void launcher.start(draft)}
      onClose={onClose}
    />
  );
}

export function AppNewTask() {
  const open = useNewTaskStore((s) => s.open);
  const projectId = useNewTaskStore((s) => s.projectId);
  const place = useNewTaskStore((s) => s.place);
  const savedAgentId = useNewTaskStore((s) => s.savedAgentId);
  const show = useNewTaskStore((s) => s.show);
  const hide = useNewTaskStore((s) => s.hide);
  const canOpen = useWorkspaceStore((s) => s.workspaces.some((item) => !item.archived));

  useEffect(() => {
    if (!open || canOpen) return;
    hide();
    notifyCompact({ tone: "neutral", title: "Add a workspace first" });
  }, [open, canOpen, hide]);

  useAppHotkey("new-task", () => show());
  useAppHotkey("new-chat", () => show(undefined, { place: "none" }));

  return open && canOpen ? (
    <NewTaskLoader
      key={`${place}:${projectId ?? "any"}:${savedAgentId ?? ""}`}
      projectId={projectId}
      place={place}
      savedAgentId={savedAgentId}
      onClose={hide}
    />
  ) : null;
}
