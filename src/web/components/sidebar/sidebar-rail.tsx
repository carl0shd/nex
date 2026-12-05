import { Fragment, type ComponentType, type ReactNode } from "react";
import { GalleryHorizontalEnd, LayoutGrid, Plus, SquarePen } from "lucide-react";
import { StatusDot } from "@/components/atoms/status-dot";
import GlideMenu from "@/components/primitives/glide-menu";
import { cn } from "@/lib/utils";
import type { InboxGroups, InboxTask } from "@/components/sidebar/types";
import { shortcutLabel } from "@/lib/app-shortcuts";

type RailIcon = ComponentType<{ width?: number; height?: number; strokeWidth?: number }>;

function RailButton({
  label,
  active = false,
  onClick,
  className,
  children,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      data-menu-row
      className={cn(
        "interactive press relative flex size-9 cursor-pointer items-center justify-center rounded-[9px] select-none",
        active && "bg-surface text-ink shadow-tab",
        className,
      )}
    >
      {children}
    </button>
  );
}

function RailGlyph({ icon: Icon, size = 16 }: { icon: RailIcon; size?: number }) {
  return <Icon width={size} height={size} strokeWidth={2} />;
}

const DOT = { running: "green", waiting: "orange", idle: "idle" } as const;
const RAIL_ORDER = ["waiting", "running", "idle"] as const;

function railLabel(task: InboxTask): string {
  const state = task.status === "waiting" ? "needs you" : task.status;
  return `${task.title} · ${state} · ${task.workspace.name}`;
}

export function SidebarRail({
  groups,
  activeTaskId,
  overviewActive = true,
  tasksActive = false,
  onSelectTask,
  onOverview,
  onTasks,
  onNewTask,
  onAddWorkspace,
  className,
}: {
  groups: InboxGroups;
  activeTaskId?: string;
  overviewActive?: boolean;
  tasksActive?: boolean;
  onSelectTask?: (taskId: string) => void;
  onOverview?: () => void;
  onTasks?: () => void;
  onNewTask?: () => void;
  onAddWorkspace?: () => void;
  className?: string;
}) {
  const needsYou = groups.waiting.length > 0;
  const shownGroups = RAIL_ORDER.map((status) => groups[status]).filter((tasks) => tasks.length);
  return (
    <aside
      aria-label="Navigation"
      className={cn("relative flex w-[52px] shrink-0 flex-col pt-1.5", className)}
    >
      <GlideMenu
        className="flex flex-col items-center gap-0.5"
        highlightClassName="left-1/2 w-9 -translate-x-1/2 rounded-[9px] bg-hover"
      >
        <RailButton
          label={`New task, ${shortcutLabel("new-task")}`}
          onClick={onNewTask}
          className="text-accent-ink"
        >
          <RailGlyph icon={SquarePen} />
        </RailButton>
        <RailButton label="Overview" active={overviewActive} onClick={onOverview}>
          <RailGlyph icon={LayoutGrid} />
        </RailButton>
        <RailButton label="Tasks" active={tasksActive} onClick={onTasks}>
          <RailGlyph icon={GalleryHorizontalEnd} />
          {needsYou && (
            <span className="absolute top-[7px] right-[7px] size-1.5 rounded-full bg-orange" />
          )}
        </RailButton>
      </GlideMenu>
      <span className="mx-auto mt-3 mb-2 h-px w-5 shrink-0 bg-line-tree" />
      <GlideMenu
        className="flex min-h-0 flex-col items-center gap-px overflow-y-auto pb-2"
        highlightClassName="left-1/2 w-9 -translate-x-1/2 rounded-[9px] bg-hover"
      >
        {shownGroups.map((tasks, index) => (
          <Fragment key={tasks[0].status}>
            {index > 0 && <span className="my-1.5 h-px w-3 shrink-0 bg-line-tree" />}
            {tasks.map((task) => (
              <RailButton
                key={task.id}
                label={railLabel(task)}
                active={task.id === activeTaskId}
                onClick={() => onSelectTask?.(task.id)}
                className="h-7"
              >
                <StatusDot
                  tone={task.env === "down" ? "red" : DOT[task.status]}
                  size={8}
                  className={cn(task.minimized && task.status === "idle" && "opacity-50")}
                />
              </RailButton>
            ))}
          </Fragment>
        ))}
      </GlideMenu>
      <div className="mt-auto flex w-full justify-center border-t border-line pt-2.5 pb-3">
        <RailButton
          label={`Add workspace, ${shortcutLabel("workspace")}`}
          onClick={onAddWorkspace}
          className="text-ink-3"
        >
          <RailGlyph icon={Plus} size={14} />
        </RailButton>
      </div>
    </aside>
  );
}
