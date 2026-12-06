import { Fragment, type ComponentType, type ReactNode } from "react";
import {
  GalleryHorizontalEnd,
  GitBranch,
  LayoutGrid,
  MessageSquare,
  Plus,
  SquarePen,
} from "lucide-react";
import GlideMenu from "@/components/primitives/glide-menu";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import { cn } from "@/lib/utils";
import type { SidebarEntry, SidebarSections } from "@/components/sidebar/types";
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

const BADGE = { running: "bg-green", waiting: "bg-orange", idle: null } as const;

function EntryMark({ entry, active }: { entry: SidebarEntry; active: boolean }) {
  const badge = entry.env === "down" ? "bg-red" : BADGE[entry.status];
  const dim = entry.minimized && entry.status === "idle";
  return (
    <>
      {entry.agent ? (
        <SavedAgentTile
          icon={entry.agent.icon}
          color={entry.agent.color}
          size={18}
          className={cn(dim && "opacity-50")}
        />
      ) : (
        <span
          className={cn(
            "flex",
            active ? "text-ink" : entry.status === "idle" ? "text-ink-3" : "text-ink-2",
            dim && "opacity-50",
          )}
        >
          <RailGlyph icon={entry.kind === "chat" ? MessageSquare : GitBranch} size={15} />
        </span>
      )}
      {badge && (
        <span className={cn("absolute top-[5px] right-[5px] size-1.5 rounded-full", badge)} />
      )}
    </>
  );
}

function railLabel(entry: SidebarEntry): string {
  const state = entry.status === "waiting" ? "needs you" : entry.status;
  return `${entry.title} · ${state} · ${entry.project ?? entry.workspace.name}`;
}

export function SidebarRail({
  sections,
  activeTaskId,
  overviewActive = true,
  tasksActive = false,
  onSelectTask,
  onOpenAgent,
  onOverview,
  onTasks,
  onNewTask,
  onAddWorkspace,
  footer,
  className,
}: {
  sections: SidebarSections;
  activeTaskId?: string;
  overviewActive?: boolean;
  tasksActive?: boolean;
  onSelectTask?: (taskId: string) => void;
  onOpenAgent?: (agentId: string) => void;
  onOverview?: () => void;
  onTasks?: () => void;
  onNewTask?: () => void;
  onAddWorkspace?: () => void;
  footer?: ReactNode;
  className?: string;
}) {
  const needsYou = sections.needsYou.length > 0;
  const shownGroups = (["needsYou", "chats", "tasks"] as const)
    .map((name) => ({ name, entries: sections[name] }))
    .filter((group) => group.entries.length > 0);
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
          label={`New, ${shortcutLabel("new-task")}`}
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
        className="flex min-h-0 flex-col items-center gap-1 overflow-y-auto pt-px pb-2"
        highlightClassName="left-1/2 w-9 -translate-x-1/2 rounded-[9px] bg-hover"
      >
        {sections.agents.map((agent) => (
          <RailButton
            key={agent.id}
            label={`New chat with ${agent.name}`}
            onClick={() => onOpenAgent?.(agent.id)}
            className="h-7"
          >
            <SavedAgentTile icon={agent.icon} color={agent.color} size={16} />
          </RailButton>
        ))}
        {shownGroups.map(({ name, entries }, index) => (
          <Fragment key={name}>
            {(index > 0 || sections.agents.length > 0) && (
              <span className="my-1.5 h-px w-3 shrink-0 bg-line-tree" />
            )}
            {entries.map((task) => (
              <RailButton
                key={task.id}
                label={railLabel(task)}
                active={task.id === activeTaskId}
                onClick={() => onSelectTask?.(task.id)}
                className="h-8"
              >
                <EntryMark entry={task} active={task.id === activeTaskId} />
              </RailButton>
            ))}
          </Fragment>
        ))}
      </GlideMenu>
      <div className="mt-auto flex w-full flex-col items-center gap-0.5 border-t border-line pt-2.5 pb-3">
        {footer}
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
