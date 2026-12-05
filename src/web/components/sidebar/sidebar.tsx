import type { ReactNode } from "react";
import { GalleryHorizontalEnd, LayoutGrid, Plus, SquarePen } from "lucide-react";
import { Kbd } from "@/components/atoms/kbd";
import GlideMenu from "@/components/primitives/glide-menu";
import { ProjectsPopover, type ProjectActions } from "@/components/sidebar/projects-popover";
import { SidebarLink } from "@/components/sidebar/sidebar-link";
import { TaskInbox } from "@/components/sidebar/task-inbox";
import type { InboxGroups, SidebarWorkspace } from "@/components/sidebar/types";
import { cn } from "@/lib/utils";
import { shortcutLabel } from "@/lib/app-shortcuts";

export function Sidebar({
  workspaces,
  groups,
  activeTaskId,
  overviewActive = !activeTaskId,
  tasksActive = false,
  creating,
  environments,
  projectActions,
  onAddWorkspace,
  onSelectTask,
  onMinimizeTask,
  onCloseTask,
  onOverview,
  onTasks,
  onNewTask,
  className,
}: {
  workspaces: SidebarWorkspace[];
  groups: InboxGroups;
  activeTaskId?: string;
  overviewActive?: boolean;
  tasksActive?: boolean;
  creating?: ReactNode;
  environments?: ReactNode;
  projectActions: ProjectActions;
  onAddWorkspace?: () => void;
  onSelectTask?: (taskId: string) => void;
  onMinimizeTask?: (taskId: string, minimized: boolean) => void;
  onCloseTask?: (taskId: string) => void;
  onOverview?: () => void;
  onTasks?: () => void;
  onNewTask?: () => void;
  className?: string;
}) {
  const needsYou = groups.waiting.length;
  return (
    <aside
      aria-label="Navigation"
      className={cn("relative flex w-[260px] shrink-0 flex-col px-2 pt-1.5", className)}
    >
      <GlideMenu className="flex flex-col gap-px">
        <SidebarLink
          icon={SquarePen}
          accentIcon
          label="New task"
          trailing={<Kbd>{shortcutLabel("new-task")}</Kbd>}
          onClick={onNewTask}
        />
        <SidebarLink
          icon={LayoutGrid}
          label="Overview"
          active={overviewActive}
          onClick={onOverview}
        />
        <SidebarLink
          icon={GalleryHorizontalEnd}
          label="Tasks"
          active={tasksActive}
          onClick={onTasks}
          trailing={
            needsYou > 0 && <span className="text-2xs text-orange tabular-nums">{needsYou}</span>
          }
        />
      </GlideMenu>
      <span className="mx-2.5 mt-3 h-px shrink-0 bg-line-tree" />
      <div className="-mx-2 mt-2 flex min-h-0 flex-col overflow-y-auto px-2 pb-2">
        <TaskInbox
          groups={groups}
          activeTaskId={activeTaskId}
          showWorkspace={workspaces.length > 1}
          onSelectTask={onSelectTask}
          onMinimizeTask={onMinimizeTask}
          onCloseTask={onCloseTask}
        />
      </div>
      {creating}
      <div className="mt-auto flex flex-col gap-1 border-t border-line pt-2.5 pb-3">
        {environments}
        <ProjectsPopover workspaces={workspaces} actions={projectActions} />
        <button
          type="button"
          onClick={onAddWorkspace}
          aria-pressed={Boolean(creating)}
          className={cn(
            "interactive press-wide flex h-[30px] cursor-pointer items-center gap-2 rounded-control px-2 text-xs font-medium select-none",
            creating ? "bg-hover-2 text-ink" : "text-ink-3 hover:bg-hover",
          )}
        >
          <Plus width={12} height={12} strokeWidth={2.25} />
          Add workspace
          <span className="ml-auto text-3xs font-normal text-ink-4">
            {shortcutLabel("workspace")}
          </span>
        </button>
      </div>
    </aside>
  );
}
