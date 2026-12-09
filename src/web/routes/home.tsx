import { useEffect, useMemo, useRef, type ComponentProps } from "react";
import { useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";
import { useNavigate } from "react-router";
import { AddAgentSlot } from "@/components/home/add-agent-slot";
import { AgentStrip, StripSummary, type StripItem } from "@/components/home/agent-strip";
import { AppHomePrompt } from "@/components/home/app-home-prompt";
import { HomeBackdrop } from "@/components/home/home-backdrop";
import { HomeHero } from "@/components/home/home-hero";
import { HomeStats } from "@/components/home/home-stats";
import { TaskGroupingToggle } from "@/components/home/task-grouping-toggle";
import { TabPicker } from "@/components/home/tab-picker";
import { TaskTabs } from "@/components/home/task-tabs";
import { TasksEmpty } from "@/components/home/tasks-empty";
import { WorkspaceSwitcher } from "@/components/home/workspace-switcher";
import { AppTaskCard } from "@/components/task/app-task-card";
import { AppExpandedTask } from "@/components/task-view/app-expanded-task";
import { useFocusHotkey } from "@/components/task-view/use-focus-hotkey";
import { useAppHotkey } from "@/hooks/use-app-hotkey";
import { useNewTaskLauncher } from "@/hooks/use-new-task-launcher";
import { useNow } from "@/hooks/use-now";
import { useUsageSummary } from "@/hooks/use-usage-summary";
import { groupByWorkspace } from "@/lib/agent-strip";
import { rangeHotkeys } from "@/lib/app-shortcuts";
import { greeting, homeScenePhase, scenePhase } from "@/lib/dither-scene";
import { memoryBudget } from "@/lib/environments";
import { nextRunText } from "@/lib/agent-form";
import { usageStats, type HomeStatsData } from "@/lib/home-stats";
import { sidebarEntries, stripSessions } from "@/lib/sidebar-model";
import { conversationCounts, statusCounts, taskStatusItems } from "@/lib/task-status";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useFocusMorphStore } from "@/stores/focus-morph.store";
import { useNewTaskStore } from "@/stores/new-task.store";
import { usePermissionStore } from "@/stores/permission.store";
import { usePreferencesStore } from "@/stores/preferences.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useSettingsStore } from "@/stores/settings.store";
import { useUsagePanelStore } from "@/stores/usage-panel.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

function OverviewHero(props: Omit<ComponentProps<typeof HomeHero>, "prompt" | "ready">) {
  const launcher = useNewTaskLauncher();
  return (
    <HomeHero
      {...props}
      ready={Boolean(launcher)}
      prompt={launcher && <AppHomePrompt launcher={launcher} />}
    />
  );
}

function Home(): React.JSX.Element {
  useFocusHotkey();
  const showNewTask = useNewTaskStore((s) => s.show);
  const focusedTaskId = useWorkspaceStore((s) => s.focusedTaskId);
  const focusClosing = useFocusMorphStore((s) => s.closing);
  const openTask = useWorkspaceStore((s) => s.openTask);
  const selectTask = useWorkspaceStore((s) => s.selectTask);
  const setTaskMinimized = useWorkspaceStore((s) => s.setTaskMinimized);
  const reorderTasks = useWorkspaceStore((s) => s.reorderTasks);
  const showTasks = useWorkspaceStore((s) => s.showTasks);
  const showOverview = useWorkspaceStore((s) => s.showOverview);
  const homeView = useWorkspaceStore((s) => s.homeView);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const personalWorkspace = useWorkspaceStore((s) => s.personalWorkspace);
  const projects = useWorkspaceStore((s) => s.projects);
  const generalProjects = useWorkspaceStore((s) => s.generalProjects);
  const sessions = useWorkspaceStore((s) => s.sessions);
  const terminals = useWorkspaceStore((s) => s.terminals);
  const activeTaskId = useWorkspaceStore((s) => s.activeTaskId);
  const requests = usePermissionStore((s) => s.requests);
  const savedAgents = useSavedAgentsStore((s) => s.agents);
  const schedules = useSavedAgentsStore((s) => s.schedules);
  const envStatus = useEnvironmentsStore((s) => s.status);
  const environments = useEnvironmentsStore((s) => s.tasks);
  const envMemory = usePreferencesStore((s) => s.prefs.envMemory);
  const showUsage = usePreferencesStore((s) => s.prefs.showUsage);
  const homeScene = usePreferencesStore((s) => s.prefs.homeScene);
  const taskGrouping = usePreferencesStore((s) => s.prefs.taskGrouping);
  const tabScope = usePreferencesStore((s) => s.prefs.tabScope);
  const setPref = usePreferencesStore((s) => s.setPref);
  const { summary } = useUsageSummary({ watch: false });
  const openUsage = useUsagePanelStore((s) => s.setOpen);
  const navigate = useNavigate();
  const addAgentHint = useSettingsStore((s) => s.addAgentHint);
  const setAddAgentHint = useSettingsStore((s) => s.setAddAgentHint);
  const nowMs = useNow(60_000);
  const now = new Date(nowMs);
  const heroRef = useRef<HTMLDivElement>(null);
  const hour = now.getHours() + now.getMinutes() / 60;
  const stripped = stripSessions({ workspaces, projects, generalProjects, sessions });
  const asking = useMemo(() => new Set(requests.map((request) => request.sessionId)), [requests]);
  const entries = useMemo(
    () =>
      sidebarEntries({
        workspaces,
        personalWorkspace,
        projects,
        generalProjects,
        sessions,
        terminals,
        savedAgents,
        asking,
      }),
    [
      workspaces,
      personalWorkspace,
      projects,
      generalProjects,
      sessions,
      terminals,
      savedAgents,
      asking,
    ],
  );
  const statusItems = useMemo(
    () => taskStatusItems(entries, nowMs, asking),
    [entries, nowMs, asking],
  );
  const groups = groupByWorkspace(stripped, entries);
  const tabbed = taskGrouping === "workspace";
  const open = tabbed ? groups.flatMap((group) => group.items) : stripped;
  const statusOf = new Map(statusItems.map((item) => [item.id, item.status]));
  const tabGroup =
    groups.find((group) => group.items.some((item) => item.id === activeTaskId)) ?? groups[0];
  const allTabs = tabScope === "all" && groups.length > 1;
  const tabItems = allTabs ? stripped : (tabGroup?.items ?? []);
  const activeTabId = tabItems.some((item) => item.id === activeTaskId)
    ? activeTaskId
    : tabItems[0]?.id;
  const lastTabOf = useRef(new Map<string, string>());
  const showStrip = !focusedTaskId || focusClosing;
  const tabWorkspaceId = tabGroup?.workspace.id;
  useEffect(() => {
    if (tabWorkspaceId && activeTabId) lastTabOf.current.set(tabWorkspaceId, activeTabId);
  }, [tabWorkspaceId, activeTabId]);
  useEffect(() => {
    if (tabbed && homeView === "tasks" && activeTabId && activeTabId !== activeTaskId)
      selectTask(activeTabId);
  }, [tabbed, homeView, activeTabId, activeTaskId, selectTask]);
  const waitingIds = new Set(
    statusItems.filter((item) => item.status === "waiting").map((item) => item.id),
  );
  const stripItem = (session: (typeof open)[number]): StripItem => ({
    id: session.id,
    name: session.title || session.name,
    waiting: waitingIds.has(session.id),
    card: <AppTaskCard sessionId={session.id} fill={tabbed} />,
  });
  const reachable = tabbed ? tabItems : open;
  const step = (offset: 1 | -1) => {
    if (reachable.length === 0) return;
    const index = reachable.findIndex((session) => session.id === activeTaskId);
    const next = reachable[(index + offset + reachable.length) % reachable.length];
    if (next) openTask(next.id);
  };
  useAppHotkey("next", () => step(1));
  useAppHotkey("previous", () => step(-1));
  useHotkeys(
    rangeHotkeys("tasks").map((hotkey, index) => ({
      hotkey: hotkey as Hotkey,
      callback: () => {
        const task = reachable[index];
        if (task) openTask(task.id);
      },
    })),
  );

  const phase = homeScenePhase(homeScene, hour);
  const backdrop = phase && (
    <HomeBackdrop
      phase={phase}
      focusRef={homeView === "overview" ? heroRef : undefined}
      quiet={homeView === "tasks"}
      solidChrome={homeView === "tasks" && Boolean(focusedTaskId) && !focusClosing}
      fullWindow
    />
  );

  if (homeView === "overview") {
    const { conversations, branches } = conversationCounts(entries, nowMs, asking);
    const nextRun = schedules
      .filter((schedule) => schedule.enabled && schedule.nextRunAt)
      .map((schedule) => schedule.nextRunAt as string)
      .toSorted()[0];
    const stats: HomeStatsData = {
      conversations,
      ...(branches.working + branches.waiting + branches.idle > 0 && { branches }),
      ...(savedAgents.length > 0 && {
        agents: { count: savedAgents.length, next: nextRunText(nextRun ?? null, now) },
      }),
      ...(showUsage ? usageStats(summary, now) : {}),
      ...(envStatus?.enabled && {
        environments: {
          running: Object.values(environments).filter((env) => env.status === "running").length,
          usedGb: envStatus.usage.usedGb,
          totalGb: memoryBudget(envStatus, envMemory),
        },
      }),
    };
    return (
      <main className="relative flex min-w-0 flex-1">
        {backdrop}
        <OverviewHero
          phase={phase ?? scenePhase(hour)}
          greeting={greeting(hour)}
          backdrop={false}
          contentRef={heroRef}
          stats={
            <HomeStats
              stats={stats}
              onTasks={showTasks}
              onUsage={() => openUsage(true)}
              onEnvironments={() => navigate("/settings", { state: { section: "environments" } })}
            />
          }
        />
      </main>
    );
  }

  const workspaceOf = new Map(entries.map((entry) => [entry.id, entry.workspace]));
  const tabs = tabItems.map((item) => ({
    id: item.id,
    name: item.title || item.name,
    status: statusOf.get(item.id) ?? "idle",
    ...(allTabs && { workspace: workspaceOf.get(item.id) }),
  }));
  const minimizeTab = (id: string) => {
    const index = tabItems.findIndex((item) => item.id === id);
    const neighbor = tabItems[index + 1] ?? tabItems[index - 1];
    setTaskMinimized(id, true);
    if (id === activeTabId && neighbor) openTask(neighbor.id);
  };
  const pickWorkspace = (workspaceId: string | null) => {
    setPref("tabScope", workspaceId ? "workspace" : "all");
    if (!workspaceId) return;
    const group = groups.find((candidate) => candidate.workspace.id === workspaceId);
    if (!group) return;
    const last = lastTabOf.current.get(workspaceId);
    const target = group.items.find((item) => item.id === last) ?? group.items[0];
    if (target) openTask(target.id);
  };

  return (
    <main className="relative flex min-w-0 flex-1">
      {backdrop}
      {!showStrip ? null : open.length === 0 ? (
        <TasksEmpty onNewTask={() => showNewTask()} onOverview={showOverview} />
      ) : (
        <AgentStrip
          items={open.map(stripItem)}
          tabs={
            tabbed && tabGroup && activeTabId
              ? {
                  activeId: activeTabId,
                  header: (
                    <WorkspaceSwitcher
                      currentId={allTabs ? null : tabGroup.workspace.id}
                      onPick={pickWorkspace}
                      workspaces={groups.map(({ workspace, items }) => {
                        const ids = new Set(items.map((item) => item.id));
                        return {
                          workspace,
                          tasks: items.length,
                          summary: (
                            <StripSummary
                              {...statusCounts(statusItems.filter((item) => ids.has(item.id)))}
                            />
                          ),
                        };
                      })}
                    />
                  ),
                  bar: (
                    <>
                      <TaskTabs
                        activeId={activeTabId}
                        onSelect={openTask}
                        onClose={minimizeTab}
                        onReorder={reorderTasks}
                        tabs={tabs}
                      />
                      <TabPicker
                        open={tabs}
                        activeId={activeTabId}
                        onNew={() => showNewTask()}
                        onOpen={openTask}
                        closed={entries
                          .filter(
                            (entry) =>
                              entry.minimized &&
                              !entry.quiet &&
                              (allTabs || entry.workspace.id === tabGroup.workspace.id),
                          )
                          .map((entry) => ({
                            id: entry.id,
                            name: entry.title,
                            status: entry.status,
                          }))}
                      />
                    </>
                  ),
                }
              : undefined
          }
          initialId={activeTaskId ?? undefined}
          onSelect={openTask}
          onReorder={reorderTasks}
          summary={
            <>
              <StripSummary {...statusCounts(statusItems)} />
              <TaskGroupingToggle
                value={taskGrouping}
                onChange={(grouping) => setPref("taskGrouping", grouping)}
              />
            </>
          }
          trailing={
            addAgentHint && (
              <AddAgentSlot
                onClick={() => {
                  setAddAgentHint(false);
                  showNewTask();
                }}
              />
            )
          }
        />
      )}
      {focusedTaskId && <AppExpandedTask sessionId={focusedTaskId} overlay={focusClosing} />}
    </main>
  );
}

export default Home;
