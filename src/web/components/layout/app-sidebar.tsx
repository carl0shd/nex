import { useLocation, useNavigate } from "react-router";
import { useMemo, useState } from "react";
import { EnvironmentsMeter, NEARLY_FULL } from "@/components/environment/machine-popover";
import { SidebarFrame } from "@/components/layout/sidebar-frame";
import { Overlay } from "@/components/primitives/overlay";
import { DeleteAgentDialog } from "@/components/sidebar/delete-agent-dialog";
import { DeleteChatDialog } from "@/components/sidebar/delete-chat-dialog";
import { NewWorkspaceRow, type NewWorkspace } from "@/components/sidebar/new-workspace-row";
import { useEnvironments, useViewedEnvironment } from "@/hooks/use-environments";
import { useNow } from "@/hooks/use-now";
import { useAppHotkey } from "@/hooks/use-app-hotkey";
import { notifyCompact } from "@/lib/notify";
import { repoAt } from "@/lib/repo-at";
import { environmentsUsage, memoryBudget } from "@/lib/environments";
import { archivedChats, buildSidebar, isQuietRun, sidebarSections } from "@/lib/sidebar-model";
import { idleCount, machineEnvironments } from "@/lib/task-environment";
import { useAddProjectStore } from "@/stores/add-project.store";
import { useAgentDialogStore } from "@/stores/agent-dialog.store";
import { useCloseTaskStore } from "@/stores/close-task.store";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useRemoveProjectStore } from "@/stores/remove-project.store";
import { useRemoveWorkspaceStore } from "@/stores/remove-workspace.store";
import { useNewTaskStore } from "@/stores/new-task.store";
import { useNewWorkspaceStore } from "@/stores/new-workspace.store";
import { usePermissionStore } from "@/stores/permission.store";
import { usePreferencesStore } from "@/stores/preferences.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const AGE_REFRESH_MS = 60_000;

function DeleteAgent({ agentId, onDone }: { agentId: string; onDone: () => void }) {
  const agent = useSavedAgentsStore((s) => s.agents.find((item) => item.id === agentId));
  const schedules = useSavedAgentsStore(
    (s) => s.schedules.filter((item) => item.agentId === agentId && item.enabled).length,
  );
  const chats = useWorkspaceStore(
    (s) => s.sessions.filter((item) => item.savedAgentId === agentId).length,
  );
  const remove = useSavedAgentsStore((s) => s.remove);
  const [deleting, setDeleting] = useState(false);
  if (!agent) return null;
  const confirm = async () => {
    setDeleting(true);
    try {
      await remove(agent.id);
      notifyCompact({ tone: "neutral", title: `${agent.name} deleted` });
    } catch {
      notifyCompact({ tone: "red", title: `Couldn’t delete ${agent.name}` });
    } finally {
      onDone();
    }
  };
  return (
    <Overlay fullWindow onClose={onDone}>
      <DeleteAgentDialog
        agent={{ name: agent.name, chats, schedules }}
        deleting={deleting}
        onCancel={onDone}
        onDelete={() => void confirm()}
      />
    </Overlay>
  );
}

function DeleteChat({ chatId, onDone }: { chatId: string; onDone: () => void }) {
  const chat = useWorkspaceStore((s) => s.archivedChats.find((item) => item.id === chatId));
  const deleteChat = useWorkspaceStore((s) => s.deleteChat);
  const [deleting, setDeleting] = useState(false);
  if (!chat) return null;
  const title = chat.title || chat.name;
  const confirm = async () => {
    setDeleting(true);
    try {
      await deleteChat(chat.id);
      notifyCompact({ tone: "neutral", title: `${title} deleted` });
    } catch {
      notifyCompact({ tone: "red", title: `Couldn’t delete ${title}` });
    } finally {
      onDone();
    }
  };
  return (
    <Overlay fullWindow onClose={onDone}>
      <DeleteChatDialog
        title={title}
        deleting={deleting}
        onCancel={onDone}
        onDelete={() => void confirm()}
      />
    </Overlay>
  );
}

export function AppSidebar() {
  const rawWorkspaces = useWorkspaceStore((s) => s.workspaces);
  const personalWorkspace = useWorkspaceStore((s) => s.personalWorkspace);
  const projects = useWorkspaceStore((s) => s.projects);
  const generalProjects = useWorkspaceStore((s) => s.generalProjects);
  const sessions = useWorkspaceStore((s) => s.sessions);
  const terminals = useWorkspaceStore((s) => s.terminals);
  const activeTaskId = useWorkspaceStore((s) => s.activeTaskId);
  const toggleWorkspace = useWorkspaceStore((s) => s.toggleWorkspace);
  const openTask = useWorkspaceStore((s) => s.openTask);
  const showOverview = useWorkspaceStore((s) => s.showOverview);
  const showTasks = useWorkspaceStore((s) => s.showTasks);
  const homeView = useWorkspaceStore((s) => s.homeView);
  const createWorkspace = useWorkspaceStore((s) => s.createWorkspace);
  const setTaskMinimized = useWorkspaceStore((s) => s.setTaskMinimized);
  const setWorkspaceHidden = useWorkspaceStore((s) => s.setWorkspaceHidden);
  const showCloseTask = useCloseTaskStore((s) => s.show);
  const showNewTask = useNewTaskStore((s) => s.show);
  const openFocus = useWorkspaceStore((s) => s.openFocus);
  const savedAgents = useSavedAgentsStore((s) => s.agents);
  const moveAgent = useSavedAgentsStore((s) => s.move);
  const archived = useWorkspaceStore((s) => s.archivedChats);
  const reopenChat = useWorkspaceStore((s) => s.reopenChat);
  const requests = usePermissionStore((s) => s.requests);
  const showAgentDialog = useAgentDialogStore((s) => s.show);
  const editAgent = useAgentDialogStore((s) => s.edit);
  const [deletingAgent, setDeletingAgent] = useState<string | null>(null);
  const [deletingChat, setDeletingChat] = useState<string | null>(null);
  const showAddProject = useAddProjectStore((s) => s.show);
  const showEditProject = useAddProjectStore((s) => s.edit);
  const showRemoveProject = useRemoveProjectStore((s) => s.show);
  const showRemoveWorkspace = useRemoveWorkspaceStore((s) => s.show);
  const renameWorkspace = useWorkspaceStore((s) => s.renameWorkspace);
  const setWorkspaceLook = useWorkspaceStore((s) => s.setWorkspaceLook);
  const creating = useNewWorkspaceStore((s) => s.creating);
  const showNewWorkspace = useNewWorkspaceStore((s) => s.show);
  const hideNewWorkspace = useNewWorkspaceStore((s) => s.hide);
  const navigate = useNavigate();
  const onHome = useLocation().pathname === "/";
  const openOverview = () => {
    navigate("/");
    showOverview();
  };
  const openTasks = () => {
    navigate("/");
    showTasks();
  };
  useAppHotkey("overview", openOverview);
  useAppHotkey("minimize-task", () => {
    if (onHome && activeTaskId) setTaskMinimized(activeTaskId, true);
  });
  const now = useNow(AGE_REFRESH_MS);
  useEnvironments();
  useViewedEnvironment(onHome ? activeTaskId : null);
  const envStatus = useEnvironmentsStore((s) => s.status);
  const environments = useEnvironmentsStore((s) => s.tasks);
  const pauseEnvironment = useEnvironmentsStore((s) => s.pauseTask);
  const pauseIdle = useEnvironmentsStore((s) => s.pauseIdle);
  const envMemory = usePreferencesStore((s) => s.prefs.envMemory);

  const workspaces = useMemo(
    () =>
      buildSidebar({
        workspaces: rawWorkspaces,
        projects,
        generalProjects,
        sessions,
        terminals,
        environments,
      }),
    [rawWorkspaces, projects, generalProjects, sessions, terminals, environments],
  );

  const sections = useMemo(
    () => ({
      ...sidebarSections({
        workspaces: rawWorkspaces,
        personalWorkspace,
        projects,
        generalProjects,
        sessions,
        terminals,
        environments,
        savedAgents,
        asking: new Set(requests.map((request) => request.sessionId)),
      }),
      archived: archivedChats(
        { workspaces: rawWorkspaces, personalWorkspace, projects, generalProjects },
        archived,
      ),
    }),
    [
      archived,
      rawWorkspaces,
      personalWorkspace,
      projects,
      generalProjects,
      sessions,
      terminals,
      environments,
      savedAgents,
      requests,
    ],
  );

  const usage = useMemo(() => {
    if (!envStatus) return null;
    const budget = memoryBudget(envStatus, envMemory);
    const all = Object.values(environments);
    const machines = machineEnvironments(
      {
        environments: all,
        sessions,
        projects,
        nearlyFull: budget > 0 && envStatus.usage.usedGb / budget >= NEARLY_FULL,
      },
      now,
    );
    return environmentsUsage(envStatus, budget, machines, idleCount(all));
  }, [envStatus, envMemory, environments, sessions, projects, now]);

  const create = async (draft: NewWorkspace) => {
    hideNewWorkspace();
    try {
      const workspace = await createWorkspace(draft);
      notifyCompact(
        {
          tone: "green",
          title: `${draft.name} created`,
          action: "Add a project",
          onAction: () => showAddProject(workspace.id),
        },
        { duration: 6000 },
      );
    } catch {
      notifyCompact({ tone: "red", title: `Couldn’t create ${draft.name}` });
    }
  };

  return (
    <>
      <SidebarFrame
        workspaces={workspaces}
        sections={sections}
        activeTaskId={onHome ? (activeTaskId ?? undefined) : undefined}
        overviewActive={onHome && !activeTaskId && homeView === "overview"}
        tasksActive={onHome && !activeTaskId && homeView === "tasks"}
        actions={{
          onSelectTask: (id) => {
            navigate("/");
            const session = sessions.find((item) => item.id === id);
            if (session && isQuietRun(session)) openFocus(id);
            else openTask(id);
          },
          onFocusTask: (id) => {
            navigate("/");
            openFocus(id);
          },
          onMinimizeTask: setTaskMinimized,
          onCloseTask: showCloseTask,
          onNewTask: () => showNewTask(),
          onNewChat: () => showNewTask(undefined, { mode: "chat" }),
          onNewAgent: () => showAgentDialog(),
          onOpenAgent: (id) => showNewTask(undefined, { mode: "chat", savedAgentId: id }),
          onEditAgent: editAgent,
          onDeleteAgent: setDeletingAgent,
          onMoveAgent: (id, move) => void moveAgent(id, move),
          onReopenChat: (id) => {
            navigate("/");
            reopenChat(id).catch(() =>
              notifyCompact({ tone: "red", title: "Couldn’t reopen the chat" }),
            );
          },
          onOpenChatFolder: (id) => {
            const folder = archived.find((session) => session.id === id)?.worktreePath;
            if (folder) void window.api.openInFinder(folder);
          },
          onDeleteChat: setDeletingChat,
        }}
        onOverview={openOverview}
        onTasks={openTasks}
        creating={creating && <NewWorkspaceRow onCreate={create} onCancel={hideNewWorkspace} />}
        environments={(compact) =>
          envStatus?.enabled &&
          usage && (
            <EnvironmentsMeter
              usage={usage}
              compact={compact}
              onPause={pauseEnvironment}
              onPauseIdle={pauseIdle}
              onSettings={() => navigate("/settings", { state: { section: "environments" } })}
            />
          )
        }
        onAddWorkspace={showNewWorkspace}
        projectActions={{
          onToggleWorkspace: toggleWorkspace,
          onNewTaskInProject: showNewTask,
          onAddProject: showAddProject,
          onRemoveProject: showRemoveProject,
          onEditProject: showEditProject,
          onHideWorkspace: (id) => setWorkspaceHidden(id, true),
          onRemoveWorkspace: showRemoveWorkspace,
          onRenameWorkspace: (id, name) => void renameWorkspace(id, name),
          onWorkspaceLookChange: (id, look) => void setWorkspaceLook(id, look),
          onOpenProjectInFinder: (id) => {
            const path = projects.find((project) => project.id === id)?.path;
            if (path) void window.api.openInFinder(path);
          },
          onDropProject: async (workspaceId, file) => {
            const repo = await repoAt(window.api.pathForFile(file));
            if (repo) showAddProject(workspaceId, repo);
          },
        }}
      />
      {deletingAgent && (
        <DeleteAgent agentId={deletingAgent} onDone={() => setDeletingAgent(null)} />
      )}
      {deletingChat && <DeleteChat chatId={deletingChat} onDone={() => setDeletingChat(null)} />}
    </>
  );
}
