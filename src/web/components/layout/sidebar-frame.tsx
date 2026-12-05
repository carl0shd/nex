import { useMemo, useState, type ReactNode } from "react";
import { Sidebar } from "@/components/sidebar/sidebar";
import { SidebarRail } from "@/components/sidebar/sidebar-rail";
import type { ProjectActions } from "@/components/sidebar/projects-popover";
import type { SidebarWorkspace } from "@/components/sidebar/types";
import { useAppHotkey } from "@/hooks/use-app-hotkey";
import { SIDEBAR_WIDTH } from "@/lib/app-chrome";
import { inboxGroups } from "@/lib/sidebar-model";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings.store";

export function SidebarFrame({
  workspaces,
  activeTaskId,
  overviewActive = !activeTaskId,
  tasksActive = false,
  creating,
  environments,
  projectActions,
  onSelectTask,
  onMinimizeTask,
  onCloseTask,
  onOverview,
  onTasks,
  onNewTask,
  onAddWorkspace,
}: {
  workspaces: SidebarWorkspace[];
  activeTaskId?: string;
  overviewActive?: boolean;
  tasksActive?: boolean;
  creating?: ReactNode;
  environments?: ReactNode;
  projectActions: ProjectActions;
  onSelectTask?: (id: string) => void;
  onMinimizeTask?: (id: string, minimized: boolean) => void;
  onCloseTask?: (id: string) => void;
  onOverview?: () => void;
  onTasks?: () => void;
  onNewTask?: () => void;
  onAddWorkspace?: () => void;
}) {
  const collapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useSettingsStore((s) => s.toggleSidebar);
  const [resizing, setResizing] = useState(false);
  const [shownCollapsed, setShownCollapsed] = useState(collapsed);
  if (shownCollapsed !== collapsed) {
    setShownCollapsed(collapsed);
    setResizing(true);
  }
  const addWorkspace = () => {
    if (collapsed) toggleSidebar();
    onAddWorkspace?.();
  };
  useAppHotkey("sidebar", toggleSidebar);
  useAppHotkey("workspace", addWorkspace);

  const groups = useMemo(() => inboxGroups(workspaces), [workspaces]);

  return (
    <div
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget) setResizing(false);
      }}
      className={cn(
        "shrink-0 transition-[width] duration-[250ms] ease-out-strong",
        resizing && "overflow-hidden",
      )}
      style={{ width: collapsed ? SIDEBAR_WIDTH.rail : SIDEBAR_WIDTH.open }}
    >
      {collapsed ? (
        <SidebarRail
          groups={groups}
          activeTaskId={activeTaskId}
          overviewActive={overviewActive}
          tasksActive={tasksActive}
          onOverview={onOverview}
          onTasks={onTasks}
          onNewTask={onNewTask}
          onAddWorkspace={addWorkspace}
          onSelectTask={onSelectTask}
          className="h-full"
        />
      ) : (
        <Sidebar
          workspaces={workspaces}
          groups={groups}
          activeTaskId={activeTaskId}
          overviewActive={overviewActive}
          tasksActive={tasksActive}
          creating={creating}
          environments={environments}
          projectActions={projectActions}
          onSelectTask={onSelectTask}
          onMinimizeTask={onMinimizeTask}
          onCloseTask={onCloseTask}
          onOverview={onOverview}
          onTasks={onTasks}
          onNewTask={onNewTask}
          onAddWorkspace={onAddWorkspace}
          className="h-full"
        />
      )}
    </div>
  );
}
