import { useMemo, useRef, type ComponentProps } from "react";
import { useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";
import { useNavigate } from "react-router";
import { AddAgentSlot } from "@/components/home/add-agent-slot";
import { AgentStrip, StripSummary, type StripItem } from "@/components/home/agent-strip";
import { AppHomePrompt } from "@/components/home/app-home-prompt";
import { HomeBackdrop } from "@/components/home/home-backdrop";
import { HomeHero } from "@/components/home/home-hero";
import { HomeStats } from "@/components/home/home-stats";
import { TaskGroupingToggle } from "@/components/home/task-grouping-toggle";
import { TasksEmpty } from "@/components/home/tasks-empty";
import { WorkspaceRowHeader } from "@/components/home/workspace-row-header";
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
import { statusCounts, taskStatusItems } from "@/lib/task-status";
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
  const grouped = taskGrouping === "workspace" && groups.length > 1;
  const open = grouped ? groups.flatMap((group) => group.items) : stripped;
  const waitingIds = new Set(
    statusItems.filter((item) => item.status === "waiting").map((item) => item.id),
  );
  const stripItem = (session: (typeof open)[number]): StripItem => ({
    id: session.id,
    name: session.title || session.name,
    waiting: waitingIds.has(session.id),
    card: <AppTaskCard sessionId={session.id} />,
  });
  const step = (offset: 1 | -1) => {
    if (open.length === 0) return;
    const index = open.findIndex((session) => session.id === activeTaskId);
    const next = open[(index + offset + open.length) % open.length];
    if (next) openTask(next.id);
  };
  useAppHotkey("next", () => step(1));
  useAppHotkey("previous", () => step(-1));
  useHotkeys(
    rangeHotkeys("tasks").map((hotkey, index) => ({
      hotkey: hotkey as Hotkey,
      callback: () => {
        const task = open[index];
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
    const kindCounts = (kind: "task" | "chat") =>
      statusCounts(
        taskStatusItems(
          entries.filter((entry) => entry.kind === kind),
          nowMs,
          asking,
        ),
      );
    const chatCounts = kindCounts("chat");
    const nextRun = schedules
      .filter((schedule) => schedule.enabled && schedule.nextRunAt)
      .map((schedule) => schedule.nextRunAt as string)
      .toSorted()[0];
    const stats: HomeStatsData = {
      tasks: kindCounts("task"),
      ...(chatCounts.working + chatCounts.waiting + chatCounts.idle > 0 && { chats: chatCounts }),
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
          plain={!phase}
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

  const showStrip = !focusedTaskId || focusClosing;
  return (
    <main className="relative flex min-w-0 flex-1">
      {backdrop}
      {!showStrip ? null : open.length === 0 ? (
        <TasksEmpty onNewTask={() => showNewTask()} onOverview={showOverview} />
      ) : (
        <AgentStrip
          items={open.map(stripItem)}
          groups={
            grouped
              ? groups.map(({ workspace, items }) => {
                  const ids = new Set(items.map((item) => item.id));
                  return {
                    id: workspace.id,
                    name: workspace.name,
                    waiting: items.some((item) => waitingIds.has(item.id)),
                    header: (
                      <WorkspaceRowHeader
                        workspace={workspace}
                        summary={
                          <StripSummary
                            {...statusCounts(statusItems.filter((item) => ids.has(item.id)))}
                          />
                        }
                      />
                    ),
                    items: items.map(stripItem),
                  };
                })
              : undefined
          }
          initialId={activeTaskId ?? undefined}
          onSelect={openTask}
          onReorder={reorderTasks}
          summary={
            <>
              <StripSummary {...statusCounts(statusItems)} />
              {groups.length > 1 && (
                <TaskGroupingToggle
                  value={taskGrouping}
                  onChange={(grouping) => setPref("taskGrouping", grouping)}
                />
              )}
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
