import { useEffect, useState } from "react";
import {
  Brain,
  Code,
  FolderOpen,
  FolderPlus,
  MessageSquare,
  MessageSquarePlus,
  PanelLeft,
  Plus,
  SunMoon,
  Bot,
} from "lucide-react";
import type { MemoryHit } from "@native/memory/types";
import {
  CommandPalette,
  type CommandGroup,
  type CommandHint,
  type CommandItem,
  type CommandTaskStatus,
} from "@/components/command/command-palette";
import { useMemorySearch } from "@/components/command/use-memory-search";
import { useMemoryChat } from "@/components/memory/use-memory-chat";
import { lookupPrompt } from "@/lib/memory-chat";
import { memoryDate } from "@/lib/memory-journal";
import { memoryReady, useMemoryStore } from "@/stores/memory.store";
import { useAppHotkey } from "@/hooks/use-app-hotkey";
import { shortcutLabel } from "@/lib/app-shortcuts";
import { notifyCompact } from "@/lib/notify";
import { useAddProjectStore } from "@/stores/add-project.store";
import { useCommandPaletteStore } from "@/stores/command-palette.store";
import { useNewTaskStore } from "@/stores/new-task.store";
import { usePermissionStore } from "@/stores/permission.store";
import { useSettingsStore } from "@/stores/settings.store";
import { useAgentDialogStore } from "@/stores/agent-dialog.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { useOpenWithApps } from "@/hooks/use-open-with-apps";
import { appShortName } from "@/components/settings/settings-values";
import { sessionPlace } from "@/lib/session-place";
import { archivedChats, isQuietRun, shownSessions } from "@/lib/sidebar-model";

const FILE_RESULTS = 8;
const PROJECT_RESULTS = 6;
const AGENT_STATUS: Record<string, CommandTaskStatus> = {
  running: "working",
  waiting: "waiting",
  idle: "idle",
};

type ActionId =
  | "new-task"
  | "new-chat"
  | "new-agent"
  | "new-project"
  | "ide"
  | "finder"
  | "theme"
  | "sidebar"
  | "search-memory"
  | "memory-in-chat";

const MEMORY_HINTS: readonly CommandHint[] = [
  { keys: "↑↓", label: "move" },
  { keys: "↵", label: "open" },
  { keys: "⌘↵", label: "open in a chat" },
];

const memoryItem = (hit: MemoryHit): CommandItem => ({
  kind: "memory",
  id: `${hit.brain}\n${hit.path}`,
  label: hit.title,
  meta: [hit.source.label, memoryDate(hit.updatedAt)].filter(Boolean).join(" · "),
});

const lookupTitle = (query: string) => `Memory: ${query.trim()}`;

function openInEditor(app: string, path: string) {
  void window.api.openWith(app, path).then((opened) => {
    if (!opened) notifyCompact({ tone: "red", title: `Couldn’t open ${app}` });
  });
}

function useWorktreeFiles(path: string | null, enabled: boolean): string[] {
  const [files, setFiles] = useState<{ path: string; list: string[] } | null>(null);
  useEffect(() => {
    if (!enabled || !path) return;
    let cancelled = false;
    void window.api
      .listWorktreeFiles(path)
      .then((entries) => {
        if (cancelled) return;
        const list = entries.filter((entry) => entry.type === "file").map((entry) => entry.path);
        setFiles({ path, list });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [path, enabled]);
  return files?.path === path ? files.list : [];
}

export function AppCommandPalette() {
  const open = useCommandPaletteStore((s) => s.open);
  const mode = useCommandPaletteStore((s) => s.mode);
  const initialQuery = useCommandPaletteStore((s) => s.query);
  const toggle = useCommandPaletteStore((s) => s.toggle);
  const hide = useCommandPaletteStore((s) => s.hide);
  const showMemory = useCommandPaletteStore((s) => s.showMemory);
  const showAll = useCommandPaletteStore((s) => s.showAll);
  const memoryStatus = useMemoryStore((s) => s.status);
  const openSheet = useMemoryStore((s) => s.openSheet);
  const startMemoryChat = useMemoryChat();
  const [query, setQuery] = useState(initialQuery);
  const [queryFor, setQueryFor] = useState({ mode, initialQuery, open });
  if (queryFor.mode !== mode || queryFor.initialQuery !== initialQuery || queryFor.open !== open) {
    setQueryFor({ mode, initialQuery, open });
    setQuery(initialQuery);
  }
  const sessions = useWorkspaceStore((s) => s.sessions);
  const projects = useWorkspaceStore((s) => s.projects);
  const generalProjects = useWorkspaceStore((s) => s.generalProjects);
  const personalWorkspace = useWorkspaceStore((s) => s.personalWorkspace);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const terminals = useWorkspaceStore((s) => s.terminals);
  const activeTaskId = useWorkspaceStore((s) => s.activeTaskId);
  const openTask = useWorkspaceStore((s) => s.openTask);
  const openFocus = useWorkspaceStore((s) => s.openFocus);
  const archived = useWorkspaceStore((s) => s.archivedChats);
  const reopenChat = useWorkspaceStore((s) => s.reopenChat);
  const requests = usePermissionStore((s) => s.requests);
  const showNewTask = useNewTaskStore((s) => s.show);
  const showAddProject = useAddProjectStore((s) => s.show);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const toggleSidebar = useSettingsStore((s) => s.toggleSidebar);
  const { editor } = useOpenWithApps();
  useAppHotkey("palette", toggle);

  const activeTask = sessions.find((session) => session.id === activeTaskId) ?? null;
  const files = useWorktreeFiles(activeTask?.worktreePath ?? null, open);
  const canRemember = memoryReady(memoryStatus);
  const inMemory = mode === "memory";
  const memory = useMemorySearch(query, open && inMemory && canRemember);
  if (!open) return null;

  const statusOf = (sessionId: string): CommandTaskStatus => {
    if (requests.some((request) => request.sessionId === sessionId)) return "waiting";
    const agent = terminals.find(
      (terminal) => terminal.sessionId === sessionId && terminal.type === "agent",
    );
    return AGENT_STATUS[agent?.status ?? "idle"] ?? "idle";
  };
  const placeOf = (session: (typeof sessions)[number]) =>
    sessionPlace(session, { workspaces, personalWorkspace, projects, generalProjects });
  const placeName = (session: (typeof sessions)[number]) => {
    const place = placeOf(session);
    return place?.project?.name ?? place?.workspace.name ?? "";
  };
  const taskName = activeTask ? activeTask.title || activeTask.name : "";
  const workspaceForProject =
    (activeTask && placeOf(activeTask)?.workspace.id) ?? workspaces[0]?.id ?? null;

  const actions: (CommandItem & { kind: "action" })[] = [
    {
      kind: "action",
      id: "new-task",
      label: "New conversation",
      icon: Plus,
      kbd: shortcutLabel("new-task"),
    },
    {
      kind: "action",
      id: "new-chat",
      label: "New conversation without a project",
      icon: MessageSquarePlus,
      kbd: shortcutLabel("new-chat"),
    },
    {
      kind: "action",
      id: "new-agent",
      label: "New agent",
      icon: Bot,
      keywords: ["agent", "saved agent", "automation", "schedule"],
    },
    ...(canRemember && !query.trim()
      ? [
          {
            kind: "action" as const,
            id: "search-memory",
            label: "Search memory",
            icon: Brain,
            keywords: ["memory", "memories", "remember"],
          },
        ]
      : []),
    ...(workspaceForProject
      ? [{ kind: "action" as const, id: "new-project", label: "New project", icon: FolderPlus }]
      : []),
    ...(activeTask
      ? [
          ...(editor
            ? [
                {
                  kind: "action" as const,
                  id: "ide",
                  label: `Open task in ${appShortName(editor)}`,
                  icon: Code,
                  keywords: ["IDE", "editor", editor],
                },
              ]
            : []),
          { kind: "action" as const, id: "finder", label: "Open task in Finder", icon: FolderOpen },
        ]
      : []),
    { kind: "action", id: "theme", label: "Toggle light / dark", icon: SunMoon },
    {
      kind: "action",
      id: "sidebar",
      label: "Show or hide the sidebar",
      icon: PanelLeft,
      kbd: shortcutLabel("sidebar"),
    },
  ];

  const closedChats = archivedChats(
    { workspaces, personalWorkspace, projects, generalProjects },
    archived,
  );
  const openSession = (id: string, split: boolean) => {
    if (closedChats.some((chat) => chat.id === id)) {
      reopenChat(id).catch(() => notifyCompact({ tone: "red", title: "Couldn’t reopen the chat" }));
      return;
    }
    const session = sessions.find((item) => item.id === id);
    if (split || (session && isQuietRun(session))) openFocus(id);
    else openTask(id);
  };

  const workspaceName = (workspaceId: string) =>
    workspaces.find((workspace) => workspace.id === workspaceId)?.name ?? "";

  const groups: CommandGroup[] = [
    {
      id: "tasks",
      label: "Tasks",
      items: shownSessions({ workspaces, projects, generalProjects, sessions }).map((session) => ({
        kind: "task",
        id: session.id,
        label: session.title || session.name,
        project: placeName(session),
        status: statusOf(session.id),
        keywords: [session.branch, placeName(session)],
      })),
    },
    {
      id: "archived",
      label: "Archived chats",
      onlyWhenSearching: true,
      limit: PROJECT_RESULTS,
      items: closedChats.map((chat) => ({
        kind: "task" as const,
        id: chat.id,
        label: chat.title,
        project: chat.project ?? chat.workspace.name,
        status: "idle" as const,
        keywords: [chat.project ?? chat.workspace.name],
      })),
    },
    {
      id: "projects",
      label: "Projects",
      onlyWhenSearching: true,
      limit: PROJECT_RESULTS,
      items: projects
        .filter((project) =>
          workspaces.some(
            (workspace) => workspace.id === project.workspaceId && !workspace.archived,
          ),
        )
        .map((project) => ({
          kind: "project" as const,
          id: project.id,
          label: project.name,
          workspace: workspaceName(project.workspaceId),
          keywords: [workspaceName(project.workspaceId)],
        })),
    },
    ...(activeTask
      ? [
          {
            id: "files",
            label: `Files in ${taskName}`,
            onlyWhenSearching: true,
            limit: FILE_RESULTS,
            items: files.map((path) => ({ kind: "file" as const, id: path, label: path })),
          },
        ]
      : []),
    ...(canRemember && query.trim()
      ? [
          {
            id: "memory",
            label: "Memory",
            ranked: true,
            items: [
              {
                kind: "action" as const,
                id: "search-memory",
                label: `Search memory for “${query.trim()}”`,
                icon: Brain,
              },
            ],
          },
        ]
      : []),
    { id: "actions", label: "Actions", items: actions },
  ];

  const memoryGroups: CommandGroup[] = [
    ...(memory.hits.length > 0
      ? [{ id: "memories", label: "Memories", ranked: true, items: memory.hits.map(memoryItem) }]
      : []),
    ...(query.trim() || memory.hits.length > 0
      ? [
          {
            id: "memory-actions",
            label: "Actions",
            ranked: true,
            items: [
              ...(query.trim()
                ? [
                    {
                      kind: "action" as const,
                      id: "memory-in-chat",
                      label: "Search memory in a new chat",
                      icon: MessageSquare,
                    },
                  ]
                : []),
              {
                kind: "action" as const,
                id: "new-chat",
                label: "New conversation without a project",
                icon: MessageSquarePlus,
                kbd: shortcutLabel("new-chat"),
              },
            ],
          },
        ]
      : []),
  ];

  const lookUp = () =>
    startMemoryChat({ title: lookupTitle(query), prompt: lookupPrompt(query), hit: null });

  const runAction = (id: ActionId) => {
    if (id === "new-task") showNewTask(activeTask?.projectId);
    if (id === "new-chat") showNewTask(undefined, { place: "none" });
    if (id === "new-agent") useAgentDialogStore.getState().show();
    if (id === "memory-in-chat" && query.trim()) lookUp();
    if (id === "new-project" && workspaceForProject) showAddProject(workspaceForProject);
    if (id === "ide" && activeTask && editor) openInEditor(editor, activeTask.worktreePath);
    if (id === "finder" && activeTask) void window.api.openInFinder(activeTask.worktreePath);
    if (id === "theme") setTheme(resolvedTheme === "dark" ? "light" : "dark");
    if (id === "sidebar") toggleSidebar();
  };

  if (inMemory) {
    return (
      <CommandPalette
        key="memory"
        groups={canRemember ? memoryGroups : []}
        defaultQuery={initialQuery}
        placeholder="Search memory…"
        scope="Memory"
        hints={MEMORY_HINTS}
        emptyLabel={
          !canRemember
            ? "Memory is off. Turn it on in Settings › Memory."
            : !query.trim()
              ? "Type to search your memories"
              : memory.searching
                ? "Searching memory…"
                : undefined
        }
        onQueryChange={setQuery}
        onLeaveScope={() => showAll()}
        onClose={hide}
        onSelect={({ item, split }) => {
          hide();
          if (item.kind === "memory") {
            const hit = memory.hits.find((candidate) => memoryItem(candidate).id === item.id);
            if (!hit) return;
            if (split && query.trim()) {
              startMemoryChat({ title: lookupTitle(query), prompt: lookupPrompt(query), hit });
            } else openSheet(hit);
          }
          if (item.kind === "action") runAction(item.id as ActionId);
        }}
      />
    );
  }

  return (
    <CommandPalette
      key="all"
      groups={groups}
      defaultQuery={initialQuery}
      onQueryChange={setQuery}
      onClose={hide}
      onSelect={({ item, split }) => {
        if (item.kind === "action" && item.id === "search-memory") {
          showMemory(query);
          return;
        }
        hide();
        if (item.kind === "task") openSession(item.id, split);
        if (item.kind === "project") showNewTask(item.id);
        if (item.kind === "file" && activeTask) openTask(activeTask.id, `@${item.label} `);
        if (item.kind === "action") runAction(item.id as ActionId);
      }}
    />
  );
}
