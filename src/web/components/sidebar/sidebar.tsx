import type { ReactNode } from "react";
import { GalleryHorizontalEnd, LayoutGrid, MessageSquarePlus, Plus, SquarePen } from "lucide-react";
import { Kbd } from "@/components/atoms/kbd";
import GlideMenu from "@/components/primitives/glide-menu";
import { ProjectsPopover, type ProjectActions } from "@/components/sidebar/projects-popover";
import { SidebarLink } from "@/components/sidebar/sidebar-link";
import { SidebarSections, type SectionActions } from "@/components/sidebar/sidebar-sections";
import type { SidebarSections as Sections, SidebarWorkspace } from "@/components/sidebar/types";
import { cn } from "@/lib/utils";
import { shortcutLabel } from "@/lib/app-shortcuts";

export function Sidebar({
  workspaces,
  sections,
  activeTaskId,
  overviewActive = !activeTaskId,
  tasksActive = false,
  creating,
  environments,
  projectActions,
  actions,
  onAddWorkspace,
  onOverview,
  onTasks,
  className,
}: {
  workspaces: SidebarWorkspace[];
  sections: Sections;
  activeTaskId?: string;
  overviewActive?: boolean;
  tasksActive?: boolean;
  creating?: ReactNode;
  environments?: ReactNode;
  projectActions: ProjectActions;
  actions: SectionActions;
  onAddWorkspace?: () => void;
  onOverview?: () => void;
  onTasks?: () => void;
  className?: string;
}) {
  const needsYou = sections.needsYou.length;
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
          onClick={actions.onNewTask}
        />
        <SidebarLink
          icon={MessageSquarePlus}
          accentIcon
          label="New chat"
          trailing={<Kbd>{shortcutLabel("new-chat")}</Kbd>}
          onClick={actions.onNewChat}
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
        <SidebarSections
          sections={sections}
          activeTaskId={activeTaskId}
          showWorkspace={workspaces.length > 1}
          actions={actions}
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
