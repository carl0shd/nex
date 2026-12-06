import type { TaskView } from "@/components/task/task-tab-bar";
import { create } from "zustand";
import type {
  CreateProjectInput,
  CreateWorkspaceInput,
  Project,
  QuickCommand,
  Session,
  StartChatInput,
  StartWorkInput,
  UpdateProjectInput,
  Terminal,
  Workspace,
} from "@native/db/types";
import type { SessionChange } from "@native/chats/types";
import type { NexView } from "@native/nex-mcp/types";
import { placeSubset } from "@/lib/agent-strip";
import { DEFAULT_DOCK, type DockState, type DockTab } from "@/lib/dock";
import { isQuietRun, runAwaitsUser } from "@/lib/sidebar-model";
import { badgeFields, storedWorkspaceIcon, type WorkspaceIconName } from "@/lib/workspace-icons";

type TerminalState = Pick<Terminal, "id" | "sessionId" | "type" | "status" | "name" | "isPrimary">;

export type HomeView = "overview" | "tasks";

export interface FileRequest {
  sessionId: string;
  path: string;
  line?: number;
  diff?: boolean;
  request: number;
}

interface WorkspaceStore {
  workspaces: Workspace[];
  personalWorkspace: Workspace | null;
  ensurePersonalWorkspace: () => Promise<Workspace>;
  projects: Project[];
  generalProjects: Project[];
  focusedTaskId: string | null;
  openFocus: (id: string) => void;
  closeFocus: () => void;
  dock: Record<string, DockState>;
  setDock: (id: string, patch: Partial<DockState>) => void;
  fileRequest: FileRequest | null;
  revealFile: (sessionId: string, file: { path: string; line?: number; diff?: boolean }) => void;
  showInTask: (sessionId: string, view: NexView) => void;
  startChat: (input: StartChatInput) => Promise<Session>;
  archivedChats: Session[];
  loadArchived: () => Promise<void>;
  reopenChat: (id: string) => Promise<void>;
  deleteChat: (id: string) => Promise<void>;
  sessions: Session[];
  terminals: TerminalState[];
  runningSince: Record<string, number>;
  activeTaskId: string | null;
  homeView: HomeView;
  replyFocus: { sessionId: string; request: number; insert?: string } | null;
  viewRequest: { sessionId: string; request: number; view: TaskView } | null;
  taskViews: Record<string, TaskView>;
  setTaskView: (id: string, view: TaskView) => void;
  consumeReplyFocus: (request: number) => void;
  openTaskView: (id: string, view: TaskView) => void;
  loaded: boolean;
  load: () => Promise<void>;
  createWorkspace: (
    input: Pick<CreateWorkspaceInput, "name" | "color"> & {
      image: string | null;
      icon?: WorkspaceIconName | null;
    },
  ) => Promise<Workspace>;
  startTask: (input: StartWorkInput) => Promise<Session>;
  addShell: (sessionId: string) => Promise<string>;
  closeTerminal: (id: string) => Promise<void>;
  runQuickCommand: (sessionId: string, command: QuickCommand) => Promise<string>;
  openEnvironmentLogs: (sessionId: string, service?: string) => Promise<string | null>;
  renameTask: (id: string, title: string) => Promise<void>;
  reorderTasks: (orderedIds: readonly string[]) => void;
  setTaskWidth: (id: string, width: number) => void;
  turnEnvironmentOn: (id: string) => void;
  setTaskMinimized: (id: string, minimized: boolean) => void;
  setWorkspaceHidden: (id: string, hidden: boolean) => void;
  closeTask: (id: string) => Promise<void>;
  setAgentRunning: (sessionId: string, running: boolean) => void;
  createProject: (input: CreateProjectInput) => Promise<Project>;
  updateProject: (id: string, input: UpdateProjectInput) => Promise<void>;
  removeProject: (id: string) => Promise<void>;
  renameWorkspace: (id: string, name: string) => Promise<void>;
  setWorkspaceLook: (
    id: string,
    look: { color?: string; image?: string | null; icon?: WorkspaceIconName | null },
  ) => Promise<void>;
  removeWorkspace: (id: string) => Promise<void>;
  toggleWorkspace: (id: string) => void;
  selectTask: (id: string) => void;
  openTask: (id: string, insert?: string) => void;
  showOverview: () => void;
  showTasks: () => void;
}

let unsubscribeStatus: (() => void) | null = null;
let unsubscribeAgents: (() => void) | null = null;
let unsubscribeSessions: (() => void) | null = null;
const hookDriven = new Set<string>();

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => {
  const setCollapsed = (id: string, collapsed: boolean) => {
    const workspace = get().workspaces.find((item) => item.id === id);
    if (!workspace || workspace.collapsed === collapsed) return;
    set((state) => ({
      workspaces: state.workspaces.map((item) => (item.id === id ? { ...item, collapsed } : item)),
    }));
    void window.api.updateWorkspace(id, { collapsed });
  };

  const setMinimized = (id: string, minimized: boolean) => {
    const session = get().sessions.find((item) => item.id === id);
    if (!session || session.minimized === minimized) return;
    set((state) => ({
      sessions: state.sessions.map((item) => (item.id === id ? { ...item, minimized } : item)),
    }));
    void window.api.updateSession(id, { minimized });
  };

  const replaceWorkspace = (workspace: Workspace) =>
    set((state) => ({
      workspaces: state.workspaces.map((item) => (item.id === workspace.id ? workspace : item)),
    }));

  const workspaceProjectIds = (workspaceId: string) =>
    new Set(
      [...get().projects, ...get().generalProjects]
        .filter((project) => project.workspaceId === workspaceId)
        .map((project) => project.id),
    );

  const addSession = (session: Session, terminals: readonly TerminalState[]) =>
    set((state) => {
      const known = new Map(state.terminals.map((terminal) => [terminal.id, terminal]));
      const exists = state.sessions.some((item) => item.id === session.id);
      return {
        sessions: exists
          ? state.sessions.map((item) => (item.id === session.id ? session : item))
          : [...state.sessions, session],
        terminals: [
          ...state.terminals.filter((terminal) => terminal.sessionId !== session.id),
          ...terminals.map((terminal) => {
            const current = known.get(terminal.id);
            return current ? { ...terminal, status: current.status } : terminal;
          }),
        ],
      };
    });

  const knowProject = async (projectId: string) => {
    const known = (project: Project) => project.id === projectId;
    if (get().projects.some(known) || get().generalProjects.some(known)) return;
    const project = (await window.api.getProjects()).find(known);
    if (!project || project.kind !== "general" || get().generalProjects.some(known)) return;
    set((state) => ({ generalProjects: [...state.generalProjects, project] }));
  };

  const dropSession = (id: string) =>
    set((state) => ({
      sessions: state.sessions.filter((session) => session.id !== id),
      terminals: state.terminals.filter((terminal) => terminal.sessionId !== id),
      activeTaskId: state.activeTaskId === id ? null : state.activeTaskId,
      focusedTaskId: state.focusedTaskId === id ? null : state.focusedTaskId,
    }));

  const applyChange = (change: SessionChange) => {
    if (change.type === "remove") {
      dropSession(change.id);
      void get().loadArchived();
      return;
    }
    if (get().archivedChats.some((session) => session.id === change.session.id)) {
      set((state) => ({
        archivedChats: state.archivedChats.filter((session) => session.id !== change.session.id),
      }));
    }
    const isNew = !get().sessions.some((session) => session.id === change.session.id);
    addSession(change.session, change.terminals);
    void knowProject(change.session.projectId);
    if (isNew) void syncRunning(change.session.id);
  };

  const syncRunning = async (sessionId: string) => {
    const states = await window.api.agentStates();
    get().setAgentRunning(sessionId, states[sessionId] === "running");
  };

  const seeRun = (id: string) => {
    const session = get().sessions.find((item) => item.id === id);
    if (session && runAwaitsUser(session)) void window.api.seeRun(id);
  };

  const leaveFocusFor = (id: string) => {
    const focused = get().focusedTaskId;
    return focused && focused !== id ? null : focused;
  };

  const closeTasks = async (belongs: (session: Session) => boolean) => {
    const { sessions, terminals, activeTaskId } = get();
    const sessionIds = new Set(sessions.filter(belongs).map((session) => session.id));
    await Promise.all(
      terminals
        .filter((terminal) => sessionIds.has(terminal.sessionId))
        .map((terminal) => window.api.ptyKill(terminal.id)),
    );
    set((state) => ({
      sessions: state.sessions.filter((session) => !sessionIds.has(session.id)),
      terminals: state.terminals.filter((terminal) => !sessionIds.has(terminal.sessionId)),
      activeTaskId: activeTaskId && sessionIds.has(activeTaskId) ? null : activeTaskId,
      focusedTaskId:
        state.focusedTaskId && sessionIds.has(state.focusedTaskId) ? null : state.focusedTaskId,
    }));
  };

  return {
    workspaces: [],
    personalWorkspace: null,
    ensurePersonalWorkspace: async () => {
      const known = get().personalWorkspace;
      if (known) return known;
      const personal = await window.api.ensurePersonalWorkspace();
      set({ personalWorkspace: personal });
      return personal;
    },
    projects: [],
    generalProjects: [],
    focusedTaskId: null,
    dock: {},
    fileRequest: null,
    sessions: [],
    archivedChats: [],
    terminals: [],
    runningSince: {},
    activeTaskId: null,
    homeView: "overview",
    replyFocus: null,
    viewRequest: null,
    taskViews: {},
    loaded: false,

    load: async () => {
      const [workspaces, personalWorkspace, allProjects, sessions, allTerminals] =
        await Promise.all([
          window.api.getWorkspaces(),
          window.api.getPersonalWorkspace(),
          window.api.getProjects(),
          window.api.getSessions(),
          window.api.getTerminals(),
        ]);
      const sessionIds = new Set(sessions.map((session) => session.id));
      set({
        workspaces,
        personalWorkspace,
        projects: allProjects.filter((project) => project.kind !== "general"),
        generalProjects: allProjects.filter((project) => project.kind === "general"),
        sessions,
        terminals: allTerminals.filter((terminal) => sessionIds.has(terminal.sessionId)),
        loaded: true,
      });

      void get().loadArchived();
      unsubscribeSessions?.();
      unsubscribeSessions = window.api.onSessionChanged(applyChange);

      unsubscribeStatus?.();
      unsubscribeStatus = window.api.onTerminalStatus(({ id, status }) =>
        set((state) => {
          const terminal = state.terminals.find((item) => item.id === id);
          if (!terminal || (terminal.type === "agent" && hookDriven.has(terminal.sessionId))) {
            return state;
          }
          return {
            terminals: state.terminals.map((item) => (item.id === id ? { ...item, status } : item)),
          };
        }),
      );
      unsubscribeAgents?.();
      unsubscribeAgents = window.api.onAgentState(({ sessionId, state }) =>
        get().setAgentRunning(sessionId, state === "running"),
      );
      const running = await window.api.agentStates();
      for (const session of sessions)
        get().setAgentRunning(session.id, running[session.id] === "running");
    },

    createWorkspace: async ({ name, color, image, icon }) => {
      let workspace = await window.api.createWorkspace({
        name,
        color,
        icon: icon ? storedWorkspaceIcon(icon) : image ? "image" : "letter",
      });
      const imagePath = !icon && image && (await window.api.saveWorkspaceIcon(workspace.id, image));
      if (imagePath) {
        workspace = await window.api.updateWorkspace(workspace.id, { customImage: imagePath });
      }
      set((state) => ({ workspaces: [...state.workspaces, workspace] }));
      return workspace;
    },
    createProject: async (input) => {
      const project = await window.api.createProject(input);
      set((state) => ({ projects: [...state.projects, project] }));
      setCollapsed(input.workspaceId, false);
      return project;
    },
    renameWorkspace: async (id, name) => {
      const workspace = await window.api.updateWorkspace(id, { name });
      replaceWorkspace(workspace);
    },
    setWorkspaceLook: async (id, { color, image, icon }) => {
      if (color) {
        set((state) => ({
          workspaces: state.workspaces.map((item) => (item.id === id ? { ...item, color } : item)),
        }));
      }
      const customImage =
        image === undefined || icon
          ? undefined
          : image && (await window.api.saveWorkspaceIcon(id, image));
      replaceWorkspace(
        await window.api.updateWorkspace(id, {
          ...(color && { color }),
          ...badgeFields(customImage, icon),
        }),
      );
    },
    removeWorkspace: async (id) => {
      const projectIds = workspaceProjectIds(id);
      await closeTasks((session) => projectIds.has(session.projectId));
      await window.api.deleteWorkspace(id);
      set((state) => ({
        workspaces: state.workspaces.filter((workspace) => workspace.id !== id),
        projects: state.projects.filter((project) => project.workspaceId !== id),
        generalProjects: state.generalProjects.filter((project) => project.workspaceId !== id),
      }));
    },
    updateProject: async (id, input) => {
      const project = await window.api.updateProject(id, input);
      set((state) => ({
        projects: state.projects.map((item) => (item.id === id ? project : item)),
      }));
    },
    removeProject: async (id) => {
      await closeTasks((session) => session.projectId === id);
      await window.api.deleteProject(id);
      set((state) => ({ projects: state.projects.filter((project) => project.id !== id) }));
    },
    startTask: async (input) => {
      const session = await window.api.startWork(input);
      addSession(session, await window.api.getTerminalsBySession(session.id));
      set({
        activeTaskId: session.id,
        homeView: "tasks",
        focusedTaskId: leaveFocusFor(session.id),
      });
      return session;
    },
    startChat: async (input) => {
      const session = await window.api.startChat(input);
      addSession(session, await window.api.getTerminalsBySession(session.id));
      await knowProject(session.projectId);
      void syncRunning(session.id);
      set({
        activeTaskId: session.id,
        homeView: "tasks",
        focusedTaskId: leaveFocusFor(session.id),
      });
      return session;
    },
    setAgentRunning: (sessionId, running) => {
      hookDriven.add(sessionId);
      const status = running ? "running" : "idle";
      set((state) => {
        const agent = state.terminals.find(
          (terminal) => terminal.sessionId === sessionId && terminal.type === "agent",
        );
        if (!agent || agent.status === status) return state;
        const { [sessionId]: _since, ...rest } = state.runningSince;
        return {
          terminals: state.terminals.map((terminal) =>
            terminal.id === agent.id ? { ...terminal, status } : terminal,
          ),
          runningSince: running ? { ...state.runningSince, [sessionId]: Date.now() } : rest,
        };
      });
    },
    runQuickCommand: async (sessionId, command) => {
      const running = get().terminals.find(
        (terminal) =>
          terminal.sessionId === sessionId &&
          terminal.type === "shell" &&
          terminal.name === command.name,
      );
      if (running) return running.id;
      const terminal = await window.api.createSessionTerminal({
        sessionId,
        type: "shell",
        name: command.name,
        runCommand: command.command,
      });
      set((state) => ({ terminals: [...state.terminals, terminal] }));
      return terminal.id;
    },
    openEnvironmentLogs: async (sessionId, service) => {
      const terminal = await window.api.openTaskEnvironmentLogs(sessionId, service);
      if (!terminal) return null;
      set((state) =>
        state.terminals.some((item) => item.id === terminal.id)
          ? state
          : { terminals: [...state.terminals, terminal] },
      );
      return terminal.id;
    },
    setTaskWidth: (id, width) => {
      set((state) => ({
        sessions: state.sessions.map((item) => (item.id === id ? { ...item, width } : item)),
      }));
      void window.api.updateSession(id, { width });
    },
    turnEnvironmentOn: (id) => {
      set((state) => ({
        sessions: state.sessions.map((item) =>
          item.id === id ? { ...item, envOff: false } : item,
        ),
      }));
    },
    setTaskMinimized: (id, minimized) => {
      setMinimized(id, minimized);
      if (minimized && get().activeTaskId === id) set({ activeTaskId: null });
      if (minimized && get().focusedTaskId === id) set({ focusedTaskId: null });
    },
    setWorkspaceHidden: (id, archived) => {
      const projectIds = workspaceProjectIds(id);
      set((state) => {
        const active = state.sessions.find((session) => session.id === state.activeTaskId);
        return {
          workspaces: state.workspaces.map((item) =>
            item.id === id ? { ...item, archived } : item,
          ),
          activeTaskId:
            archived && active && projectIds.has(active.projectId) ? null : state.activeTaskId,
        };
      });
      void window.api.updateWorkspace(id, { archived });
      if (!archived) return;
      for (const session of get().sessions)
        if (projectIds.has(session.projectId)) void window.api.pauseTaskEnvironment(session.id);
    },
    reorderTasks: (orderedIds) => {
      const ids = placeSubset(
        get().sessions.map((session) => session.id),
        orderedIds,
      );
      const byId = new Map(get().sessions.map((session) => [session.id, session]));
      set({
        sessions: ids.flatMap((id, index) => {
          const session = byId.get(id);
          return session ? [{ ...session, sortOrder: index }] : [];
        }),
      });
      void window.api.reorderSessions(ids);
    },
    renameTask: async (id, title) => {
      set((state) => ({
        sessions: state.sessions.map((item) => (item.id === id ? { ...item, title } : item)),
      }));
      const session = await window.api.updateSession(id, { title });
      set((state) => ({
        sessions: state.sessions.map((item) => (item.id === id ? session : item)),
      }));
    },
    closeTask: async (id) => {
      await window.api.deleteSession(id, true);
      dropSession(id);
    },
    closeTerminal: async (id) => {
      await window.api.deleteTerminal(id);
      set((state) => ({ terminals: state.terminals.filter((terminal) => terminal.id !== id) }));
    },
    addShell: async (sessionId) => {
      const terminal = await window.api.createSessionTerminal({ sessionId, type: "shell" });
      set((state) => ({ terminals: [...state.terminals, terminal] }));
      return terminal.id;
    },
    toggleWorkspace: (id) => {
      const workspace = get().workspaces.find((item) => item.id === id);
      if (workspace) setCollapsed(id, !workspace.collapsed);
    },
    selectTask: (id) => {
      seeRun(id);
      setMinimized(id, false);
      set({ activeTaskId: id, homeView: "tasks", focusedTaskId: leaveFocusFor(id) });
    },
    openTask: (id, insert) => {
      seeRun(id);
      setMinimized(id, false);
      set((state) => ({
        activeTaskId: id,
        homeView: "tasks",
        focusedTaskId: leaveFocusFor(id),
        replyFocus: { sessionId: id, request: (state.replyFocus?.request ?? 0) + 1, insert },
      }));
    },
    openTaskView: (id, view) => {
      setMinimized(id, false);
      set((state) => ({
        activeTaskId: id,
        homeView: "tasks",
        focusedTaskId: leaveFocusFor(id),
        taskViews: { ...state.taskViews, [id]: view },
        viewRequest: { sessionId: id, request: (state.viewRequest?.request ?? 0) + 1, view },
      }));
    },
    setTaskView: (id, view) =>
      set((state) =>
        state.taskViews[id] === view ? state : { taskViews: { ...state.taskViews, [id]: view } },
      ),
    consumeReplyFocus: (request) =>
      set((state) => (state.replyFocus?.request === request ? { replyFocus: null } : state)),
    showOverview: () => set({ activeTaskId: null, homeView: "overview", focusedTaskId: null }),
    loadArchived: async () => {
      const archived = (await window.api.getArchivedSessions()) ?? [];
      set({ archivedChats: archived.filter((session) => session.kind === "chat") });
    },
    deleteChat: async (id) => {
      await window.api.deleteChat(id);
      set((state) => ({
        archivedChats: state.archivedChats.filter((session) => session.id !== id),
      }));
    },
    reopenChat: async (id) => {
      const restored = await window.api.restoreSession(id);
      if (!get().sessions.some((session) => session.id === id)) addSession(restored, []);
      set((state) => ({
        archivedChats: state.archivedChats.filter((session) => session.id !== id),
      }));
      if (isQuietRun(restored)) get().openFocus(id);
      else get().openTask(id);
    },
    openFocus: (id) => {
      seeRun(id);
      setMinimized(id, false);
      set({ activeTaskId: id, homeView: "tasks", focusedTaskId: id });
    },
    closeFocus: () => set({ focusedTaskId: null }),
    setDock: (id, patch) =>
      set((state) => ({
        dock: { ...state.dock, [id]: { ...(state.dock[id] ?? DEFAULT_DOCK), ...patch } },
      })),
    showInTask: (sessionId, view) => {
      const { focusedTaskId, setDock, openFocus, openTaskView } = get();
      if (view === "agent") {
        if (focusedTaskId !== sessionId) openTaskView(sessionId, "agent");
        return;
      }
      const tab: DockTab = view;
      if (focusedTaskId === sessionId || tab === "files" || tab === "browser") {
        if (focusedTaskId !== sessionId) openFocus(sessionId);
        setDock(sessionId, { open: true, tab });
        return;
      }
      if (tab !== "changes" && tab !== "notes" && tab !== "shell") return;
      openTaskView(sessionId, tab);
    },
    revealFile: (sessionId, file) => {
      set((state) => ({
        fileRequest: { sessionId, ...file, request: (state.fileRequest?.request ?? 0) + 1 },
      }));
      get().showInTask(sessionId, file.diff ? "changes" : "files");
    },
    showTasks: () => set({ homeView: "tasks" }),
  };
});
