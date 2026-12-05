import { useState } from "react";
import { Monogram } from "@/components/atoms/entity-chip";
import GlideMenu from "@/components/primitives/glide-menu";
import { TaskRow } from "@/components/sidebar/task-row";
import type { InboxGroups, InboxTask, SidebarTaskStatus } from "@/components/sidebar/types";
import { IDLE_SHOWN } from "@/lib/sidebar-model";
import { cn } from "@/lib/utils";

const GROUPS: { status: SidebarTaskStatus; label: string }[] = [
  { status: "waiting", label: "Needs you" },
  { status: "running", label: "Running" },
  { status: "idle", label: "Idle" },
];

function WorkspaceMark({ task }: { task: InboxTask }) {
  return (
    <span title={`${task.workspace.name} · ${task.project}`} className="flex shrink-0">
      <Monogram
        size="xs"
        color={task.workspace.color}
        image={task.workspace.image}
        icon={task.workspace.icon}
      >
        {task.workspace.name[0]}
      </Monogram>
    </span>
  );
}

function GroupLabel({ label, count, urgent }: { label: string; count: number; urgent: boolean }) {
  return (
    <span className="flex h-6 items-center gap-1.5 px-2 text-2xs font-medium text-ink-3">
      {label}
      <span className={cn("font-normal tabular-nums", urgent ? "text-orange" : "text-ink-4")}>
        {count}
      </span>
    </span>
  );
}

export function TaskInbox({
  groups,
  activeTaskId,
  showWorkspace,
  onSelectTask,
  onMinimizeTask,
  onCloseTask,
}: {
  groups: InboxGroups;
  activeTaskId?: string;
  showWorkspace: boolean;
  onSelectTask?: (taskId: string) => void;
  onMinimizeTask?: (taskId: string, minimized: boolean) => void;
  onCloseTask?: (taskId: string) => void;
}) {
  const [allIdle, setAllIdle] = useState(false);
  const hiddenIdle = allIdle ? 0 : Math.max(groups.idle.length - IDLE_SHOWN, 0);
  const shown = (status: SidebarTaskStatus) =>
    status === "idle" ? groups.idle.slice(0, groups.idle.length - hiddenIdle) : groups[status];

  if (GROUPS.every(({ status }) => groups[status].length === 0)) {
    return <span className="px-2 py-1.5 text-xs text-ink-4">No tasks yet</span>;
  }

  return (
    <GlideMenu className="flex flex-col gap-3" highlightClassName="rounded-control bg-hover">
      {GROUPS.filter(({ status }) => groups[status].length > 0).map(({ status, label }) => (
        <div key={status} className="flex flex-col gap-px">
          <GroupLabel label={label} count={groups[status].length} urgent={status === "waiting"} />
          {shown(status).map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              active={task.id === activeTaskId}
              trailing={showWorkspace && <WorkspaceMark task={task} />}
              onClick={() => onSelectTask?.(task.id)}
              onMinimize={onMinimizeTask && ((minimized) => onMinimizeTask(task.id, minimized))}
              onClose={onCloseTask && (() => onCloseTask(task.id))}
            />
          ))}
          {status === "idle" && groups.idle.length > IDLE_SHOWN && (
            <button
              type="button"
              onClick={() => setAllIdle((all) => !all)}
              data-menu-row
              className="interactive press-wide flex h-7 w-full cursor-pointer items-center rounded-control px-2 text-xs text-ink-4 select-none hover:text-ink-2"
            >
              {allIdle ? "Show less" : `Show ${hiddenIdle} more`}
            </button>
          )}
        </div>
      ))}
    </GlideMenu>
  );
}
