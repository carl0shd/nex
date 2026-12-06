import { useState } from "react";
import { ChevronDown, Clock } from "lucide-react";
import { Expand } from "@/components/atoms/expand";
import { Monogram } from "@/components/atoms/entity-chip";
import GlideMenu from "@/components/primitives/glide-menu";
import { AgentRow } from "@/components/sidebar/agent-row";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import { SectionLabel } from "@/components/sidebar/section-label";
import { TaskRow } from "@/components/sidebar/task-row";
import type {
  SidebarEntry,
  SidebarSections as Sections,
  WorkspaceMark,
} from "@/components/sidebar/types";
import type { AgentMove } from "@/lib/agent-order";
import { collapseIdle } from "@/lib/sidebar-model";
import { cn } from "@/lib/utils";

export interface SectionActions {
  onSelectTask?: (id: string) => void;
  onFocusTask?: (id: string) => void;
  onMinimizeTask?: (id: string, minimized: boolean) => void;
  onCloseTask?: (id: string) => void;
  onNewTask?: () => void;
  onNewChat?: () => void;
  onNewAgent?: () => void;
  onOpenAgent?: (id: string) => void;
  onEditAgent?: (id: string) => void;
  onDeleteAgent?: (id: string) => void;
  onMoveAgent?: (id: string, move: AgentMove) => void;
}

function WorkspaceBadge({ workspace, project }: { workspace: WorkspaceMark; project?: string }) {
  return (
    <span
      title={project ? `${workspace.name} · ${project}` : workspace.name}
      className="flex shrink-0"
    >
      <Monogram size="xs" color={workspace.color} image={workspace.image} icon={workspace.icon}>
        {workspace.name[0]}
      </Monogram>
    </span>
  );
}

function EntryTrailing({ entry, showWorkspace }: { entry: SidebarEntry; showWorkspace: boolean }) {
  return (
    <>
      {entry.automatic && (
        <span title={entry.late ? "Automatic run, late" : "Automatic run"} className="flex">
          <Clock width={12} height={12} strokeWidth={2} className="shrink-0 text-ink-4" />
        </span>
      )}
      {entry.late && <span className="shrink-0 text-3xs text-ink-4">late</span>}
      {entry.agent ? (
        <span title={entry.agent.name} className="flex shrink-0">
          <SavedAgentTile icon={entry.agent.icon} color={entry.agent.color} size={16} />
        </span>
      ) : (
        showWorkspace && (
          <WorkspaceBadge workspace={entry.workspace} project={entry.project ?? undefined} />
        )
      )}
    </>
  );
}

function EntryRow({
  entry,
  active,
  showWorkspace,
  dim = false,
  actions,
}: {
  entry: SidebarEntry;
  active: boolean;
  showWorkspace: boolean;
  dim?: boolean;
  actions: SectionActions;
}) {
  const { onSelectTask, onFocusTask, onMinimizeTask, onCloseTask } = actions;
  return (
    <TaskRow
      task={entry}
      active={active}
      dim={dim}
      closeLabel={entry.kind === "chat" ? "Close chat" : "Close task"}
      trailing={<EntryTrailing entry={entry} showWorkspace={showWorkspace} />}
      onClick={() => onSelectTask?.(entry.id)}
      onFocus={onFocusTask && (() => onFocusTask(entry.id))}
      onMinimize={onMinimizeTask && ((minimized) => onMinimizeTask(entry.id, minimized))}
      onClose={onCloseTask && (() => onCloseTask(entry.id))}
    />
  );
}

function QuietRuns({
  runs,
  activeTaskId,
  showWorkspace,
  actions,
}: {
  runs: SidebarEntry[];
  activeTaskId?: string;
  showWorkspace: boolean;
  actions: SectionActions;
}) {
  const [open, setOpen] = useState(() => runs.some((run) => run.id === activeTaskId));
  return (
    <>
      <button
        type="button"
        data-menu-row
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
        className="interactive press-wide relative flex h-7 w-full cursor-pointer items-center gap-2 rounded-control pr-2 pl-9 text-xs text-ink-4 select-none hover:text-ink-3"
      >
        <span className="truncate tabular-nums">
          {runs.length} {runs.length === 1 ? "check" : "checks"} · nothing new
        </span>
        <ChevronDown
          width={11}
          height={11}
          strokeWidth={2.25}
          className={cn(
            "ml-auto shrink-0 transition-[rotate] duration-200 ease-out-strong",
            !open && "-rotate-90",
          )}
        />
      </button>
      <Expand open={open}>
        <div className="flex flex-col gap-px pl-4">
          {runs.map((run) => (
            <EntryRow
              key={run.id}
              entry={{ ...run, agent: undefined }}
              active={run.id === activeTaskId}
              showWorkspace={showWorkspace}
              dim
              actions={actions}
            />
          ))}
        </div>
      </Expand>
    </>
  );
}

function EntryList({
  entries,
  activeTaskId,
  showWorkspace,
  actions,
}: {
  entries: SidebarEntry[];
  activeTaskId?: string;
  showWorkspace: boolean;
  actions: SectionActions;
}) {
  const [all, setAll] = useState(false);
  const { shown } = collapseIdle(entries, all);
  const { hidden } = collapseIdle(entries, false);
  return (
    <>
      {shown.map((entry) => (
        <EntryRow
          key={entry.id}
          entry={entry}
          active={entry.id === activeTaskId}
          showWorkspace={showWorkspace}
          actions={actions}
        />
      ))}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll((shownAll) => !shownAll)}
          data-menu-row
          className="interactive press-wide flex h-7 w-full cursor-pointer items-center rounded-control px-2 text-xs text-ink-4 select-none hover:text-ink-2"
        >
          {all ? "Show less" : `Show ${hidden} more`}
        </button>
      )}
    </>
  );
}

export function SidebarSections({
  sections,
  activeTaskId,
  showWorkspace,
  actions,
}: {
  sections: Sections;
  activeTaskId?: string;
  showWorkspace: boolean;
  actions: SectionActions;
}) {
  const { needsYou, agents, chats, tasks } = sections;
  const list = { activeTaskId, showWorkspace, actions };
  return (
    <GlideMenu className="flex flex-col gap-3" highlightClassName="rounded-control bg-hover">
      {needsYou.length > 0 && (
        <div className="flex flex-col gap-px">
          <SectionLabel label="Needs you" count={needsYou.length} urgent />
          {needsYou.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              active={entry.id === activeTaskId}
              showWorkspace={showWorkspace}
              actions={actions}
            />
          ))}
        </div>
      )}
      <div className="flex flex-col gap-px">
        <SectionLabel
          label="Agents"
          count={agents.length}
          addLabel="New agent"
          onAdd={actions.onNewAgent}
        />
        {agents.map((agent, index) => (
          <div key={agent.id} className="flex flex-col gap-px">
            <AgentRow
              agent={agent}
              badge={showWorkspace && <WorkspaceBadge workspace={agent.workspace} />}
              onOpen={actions.onOpenAgent && (() => actions.onOpenAgent?.(agent.id))}
              onEdit={actions.onEditAgent && (() => actions.onEditAgent?.(agent.id))}
              onMoveUp={
                actions.onMoveAgent && agents[index - 1]?.workspace.id === agent.workspace.id
                  ? () => actions.onMoveAgent?.(agent.id, -1)
                  : undefined
              }
              onMoveDown={
                actions.onMoveAgent && agents[index + 1]?.workspace.id === agent.workspace.id
                  ? () => actions.onMoveAgent?.(agent.id, 1)
                  : undefined
              }
              onDelete={actions.onDeleteAgent && (() => actions.onDeleteAgent?.(agent.id))}
            />
            {agent.quiet.length > 0 && <QuietRuns runs={agent.quiet} {...list} />}
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-px">
        <SectionLabel
          label="Chats"
          count={chats.length}
          addLabel="New chat"
          onAdd={actions.onNewChat}
        />
        <EntryList entries={chats} {...list} />
      </div>
      <div className="flex flex-col gap-px">
        <SectionLabel
          label="Tasks"
          count={tasks.length}
          addLabel="New task"
          onAdd={actions.onNewTask}
        />
        <EntryList entries={tasks} {...list} />
      </div>
    </GlideMenu>
  );
}
