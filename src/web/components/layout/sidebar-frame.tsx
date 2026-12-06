import { useState, type ReactNode } from "react";
import { Sidebar } from "@/components/sidebar/sidebar";
import { SidebarRail } from "@/components/sidebar/sidebar-rail";
import { ProjectsPopover, type ProjectActions } from "@/components/sidebar/projects-popover";
import type { SectionActions } from "@/components/sidebar/sidebar-sections";
import type { SidebarSections, SidebarWorkspace } from "@/components/sidebar/types";
import { useAppHotkey } from "@/hooks/use-app-hotkey";
import { SIDEBAR_WIDTH } from "@/lib/app-chrome";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings.store";

export function SidebarFrame({
  workspaces,
  sections,
  activeTaskId,
  overviewActive = !activeTaskId,
  tasksActive = false,
  creating,
  environments,
  projectActions,
  actions,
  onOverview,
  onTasks,
  onAddWorkspace,
}: {
  workspaces: SidebarWorkspace[];
  sections: SidebarSections;
  activeTaskId?: string;
  overviewActive?: boolean;
  tasksActive?: boolean;
  creating?: ReactNode;
  environments?: (compact: boolean) => ReactNode;
  projectActions: ProjectActions;
  actions: SectionActions;
  onOverview?: () => void;
  onTasks?: () => void;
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
          sections={sections}
          activeTaskId={activeTaskId}
          overviewActive={overviewActive}
          tasksActive={tasksActive}
          onOverview={onOverview}
          onTasks={onTasks}
          onNewTask={actions.onNewTask}
          onOpenAgent={actions.onOpenAgent}
          onAddWorkspace={addWorkspace}
          onSelectTask={actions.onSelectTask}
          footer={
            <>
              {environments?.(true)}
              <ProjectsPopover workspaces={workspaces} actions={projectActions} compact />
            </>
          }
          className="h-full"
        />
      ) : (
        <Sidebar
          workspaces={workspaces}
          sections={sections}
          activeTaskId={activeTaskId}
          overviewActive={overviewActive}
          tasksActive={tasksActive}
          creating={creating}
          environments={environments?.(false)}
          projectActions={projectActions}
          actions={actions}
          onOverview={onOverview}
          onTasks={onTasks}
          onAddWorkspace={onAddWorkspace}
          className="h-full"
        />
      )}
    </div>
  );
}
