import { useState } from "react";
import { Clock } from "lucide-react";
import { WorkspaceMonogram } from "@/components/atoms/entity-chip";
import GlideMenu from "@/components/primitives/glide-menu";
import { AgentRow } from "@/components/sidebar/agent-row";
import { ArchivedChatRow } from "@/components/sidebar/archived-chat-row";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import { SectionLabel } from "@/components/sidebar/section-label";
import { SidebarDisclosure } from "@/components/sidebar/sidebar-disclosure";
import { TaskRow } from "@/components/sidebar/task-row";
import type {
  ArchivedChat,
  SidebarEntry,
  SidebarSections as Sections,
  WorkspaceMark,
} from "@/components/sidebar/types";
import type { AgentMove } from "@/lib/agent-order";
import { ARCHIVED_SHOWN, collapseIdle } from "@/lib/sidebar-model";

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
  onReopenChat?: (id: string) => void;
  onOpenChatFolder?: (id: string) => void;
  onDeleteChat?: (id: string) => void;
}

function WorkspaceBadge({ workspace, project }: { workspace: WorkspaceMark; project?: string }) {
  return (
    <WorkspaceMonogram
      workspace={workspace}
      size="xs"
      title={project ? `${workspace.name} · ${project}` : workspace.name}
    />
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
    <SidebarDisclosure
      label={`${runs.length} ${runs.length === 1 ? "check" : "checks"} · nothing new`}
      open={open}
      onToggle={() => setOpen((shown) => !shown)}
      className="pl-9"
    >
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
    </SidebarDisclosure>
  );
}

function ArchivedChats({
  chats,
  showWorkspace,
  actions,
}: {
  chats: readonly ArchivedChat[];
  showWorkspace: boolean;
  actions: SectionActions;
}) {
  const [open, setOpen] = useState(false);
  const { onReopenChat, onOpenChatFolder, onDeleteChat } = actions;
  if (chats.length === 0 || !onReopenChat || !onOpenChatFolder || !onDeleteChat) return null;
  return (
    <SidebarDisclosure
      label={`Archived · ${chats.length}`}
      open={open}
      onToggle={() => setOpen((shown) => !shown)}
    >
      <div className="flex flex-col gap-px">
        {chats.slice(0, ARCHIVED_SHOWN).map((chat) => (
          <ArchivedChatRow
            key={chat.id}
            chat={chat}
            badge={
              showWorkspace && (
                <WorkspaceBadge workspace={chat.workspace} project={chat.project ?? undefined} />
              )
            }
            onReopen={() => onReopenChat(chat.id)}
            onOpenFolder={() => onOpenChatFolder(chat.id)}
            onDelete={() => onDeleteChat(chat.id)}
          />
        ))}
      </div>
    </SidebarDisclosure>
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
  const { needsYou, agents, chats, tasks, archived = [] } = sections;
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
      {agents.length > 0 && (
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
      )}
      {(chats.length > 0 || archived.length > 0) && (
        <div className="flex flex-col gap-px">
          <SectionLabel
            label="Chats"
            count={chats.length}
            addLabel="New chat"
            onAdd={actions.onNewChat}
          />
          <EntryList entries={chats} {...list} />
          <ArchivedChats chats={archived} showWorkspace={showWorkspace} actions={actions} />
        </div>
      )}
      {tasks.length > 0 && (
        <div className="flex flex-col gap-px">
          <SectionLabel
            label="Tasks"
            count={tasks.length}
            addLabel="New task"
            onAdd={actions.onNewTask}
          />
          <EntryList entries={tasks} {...list} />
        </div>
      )}
    </GlideMenu>
  );
}
