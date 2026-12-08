import { useState } from "react";
import {
  Bot,
  Clock,
  Code,
  Copy,
  Ellipsis,
  FolderOpen,
  GitBranch,
  Maximize2,
  Minus,
  PenLine,
  SquareTerminal,
  X,
} from "lucide-react";
import { EditableText } from "@/components/atoms/editable-text";
import { Monogram } from "@/components/atoms/entity-chip";
import { IconButton } from "@/components/atoms/icon-button";
import { StatusPill } from "@/components/atoms/status-pill";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem, MenuSeparator } from "@/components/primitives/menu";
import { StartBranchButton } from "@/components/task/start-branch-button";
import type { StartBranchAction } from "@/hooks/use-start-branch";
import type { WorkspaceIconName } from "@/lib/workspace-icons";

export type TaskStatus = "working" | "waiting" | "idle";

export interface OpenWithAction {
  app: string;
  run: () => void;
}

export interface TaskActions {
  onRename?: (title: string) => void;
  onOpenInFinder?: () => void;
  openInEditor?: OpenWithAction;
  openInTerminal?: OpenWithAction;
  onCopyBranch?: () => void;
  onSaveAsAgent?: () => void;
  startBranch?: StartBranchAction;
  onExpand?: () => void;
  onMinimize?: () => void;
  onClose?: () => void;
}

const PILL = {
  working: { tone: "green", label: "Working" },
  waiting: { tone: "orange", label: "Needs you" },
  idle: { tone: "neutral", label: "Idle" },
} as const;

export type AutomaticRun = "on-time" | "late";

function ChatMeta({ place, automatic }: { place: string; automatic?: AutomaticRun }) {
  return (
    <>
      <span title={place} className="truncate">
        {place}
      </span>
      <span className="shrink-0">· Chat</span>
      {automatic && (
        <span
          title={automatic === "late" ? "Automatic run, late" : "Automatic run"}
          className="flex shrink-0 items-center gap-1"
        >
          <span>·</span>
          <Clock width={11} height={11} strokeWidth={2.25} />
          {automatic === "late" && <span>late</span>}
        </span>
      )}
    </>
  );
}

export function TaskHeader({
  title,
  project,
  branch,
  kind = "task",
  automatic,
  workspace,
  status,
  cost,
  actions = {},
}: {
  title: string;
  project: string;
  branch: string;
  kind?: "task" | "chat";
  automatic?: AutomaticRun;
  workspace: { name: string; color: string; image?: string; icon?: WorkspaceIconName };
  status: TaskStatus;
  cost?: string;
  actions?: TaskActions;
}) {
  const noun = kind === "chat" ? "chat" : "task";
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const run = (action?: () => void) => () => {
    setMenuOpen(false);
    action?.();
  };

  return (
    <header
      data-drag-handle
      className="flex h-[60px] shrink-0 items-center gap-2.5 border-b border-line-soft pr-2 pl-4"
    >
      <Monogram size="md" color={workspace.color} image={workspace.image} icon={workspace.icon}>
        {workspace.name[0]}
      </Monogram>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <EditableText
          label={kind === "chat" ? "Chat name" : "Task name"}
          value={title}
          editing={renaming}
          onEditingChange={setRenaming}
          onSave={(next) => actions.onRename?.(next)}
          className="-ml-1.5 h-5 flex-none rounded-[5px] text-base leading-5 font-medium"
        />
        <span className="flex min-w-0 items-center gap-[5px] text-2xs whitespace-nowrap text-ink-4">
          {kind === "chat" ? (
            <ChatMeta place={project} automatic={automatic} />
          ) : (
            <>
              <span className="shrink-0">{project}</span>
              <span className="text-ink-6">/</span>
              <GitBranch width={11} height={11} strokeWidth={2.25} className="shrink-0" />
              <span title={branch} className="truncate">
                {branch}
              </span>
            </>
          )}
          {cost && (
            <span title={`Spent on this ${noun}`} className="shrink-0 tabular-nums">
              · {cost}
            </span>
          )}
        </span>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {actions.startBranch && (
          <span className="mr-1.5 flex">
            <StartBranchButton action={actions.startBranch} />
          </span>
        )}
        <StatusPill tone={PILL[status].tone}>{PILL[status].label}</StatusPill>
        <span className="w-1.5" />
        {actions.onExpand && (
          <IconButton aria-label="Open in focus" title="Open in focus" onClick={actions.onExpand}>
            <Maximize2 width={14} height={14} strokeWidth={2} />
          </IconButton>
        )}
        {actions.onMinimize && (
          <IconButton aria-label="Minimize" title="Minimize" onClick={actions.onMinimize}>
            <Minus width={15} height={15} strokeWidth={2} />
          </IconButton>
        )}
        <AnchoredPopover
          open={menuOpen}
          onOpenChange={setMenuOpen}
          align="end"
          side="bottom"
          strategy="fixed"
          trigger={
            <IconButton
              aria-label="More actions"
              aria-expanded={menuOpen}
              pressed={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Ellipsis width={15} height={15} strokeWidth={2} />
            </IconButton>
          }
        >
          <Menu width={200}>
            <MenuItem icon={PenLine} onSelect={run(() => setRenaming(true))}>
              Rename
            </MenuItem>
            <MenuItem icon={FolderOpen} onSelect={run(actions.onOpenInFinder)}>
              Open in Finder
            </MenuItem>
            {actions.openInEditor && (
              <MenuItem icon={Code} onSelect={run(actions.openInEditor.run)}>
                Open in {actions.openInEditor.app}
              </MenuItem>
            )}
            {actions.openInTerminal && (
              <MenuItem icon={SquareTerminal} onSelect={run(actions.openInTerminal.run)}>
                Open in {actions.openInTerminal.app}
              </MenuItem>
            )}
            {actions.onCopyBranch && (
              <MenuItem icon={Copy} onSelect={run(actions.onCopyBranch)}>
                Copy branch name
              </MenuItem>
            )}
            {actions.startBranch && !actions.startBranch.disabled && (
              <MenuItem icon={GitBranch} onSelect={run(actions.startBranch.run)}>
                Start a branch
              </MenuItem>
            )}
            {actions.onSaveAsAgent && (
              <MenuItem icon={Bot} onSelect={run(actions.onSaveAsAgent)}>
                Save as agent
              </MenuItem>
            )}
            <MenuSeparator />
            <MenuItem icon={X} danger onSelect={run(actions.onClose)}>
              Close {noun}
            </MenuItem>
          </Menu>
        </AnchoredPopover>
      </div>
    </header>
  );
}
