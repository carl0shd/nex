import { useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Bot,
  Code,
  Copy,
  Ellipsis,
  FolderOpen,
  GitBranch,
  Minus,
  PanelRight,
  PenLine,
  SquareTerminal,
  X,
} from "lucide-react";
import { EditableText } from "@/components/atoms/editable-text";
import { IconButton } from "@/components/atoms/icon-button";
import { StatusPill } from "@/components/atoms/status-pill";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem, MenuSeparator } from "@/components/primitives/menu";
import { StartBranchButton } from "@/components/task/start-branch-button";
import type { OpenWithAction, TaskStatus } from "@/components/task/task-header";
import type { StartBranchAction } from "@/hooks/use-start-branch";

const PILL = {
  working: { tone: "green", label: "Working" },
  waiting: { tone: "orange", label: "Needs you" },
  idle: { tone: "neutral", label: "Idle" },
} as const;

export interface TaskViewActions {
  onBack: () => void;
  onRename: (title: string) => void;
  onMinimize: () => void;
  onClose: () => void;
  onOpenInFinder?: () => void;
  openInEditor?: OpenWithAction;
  openInTerminal?: OpenWithAction;
  onCopyBranch?: () => void;
  onSaveAsAgent?: () => void;
  startBranch?: StartBranchAction;
}

export function TaskViewHeader({
  title,
  status,
  meta,
  kind,
  tools,
  chips,
  dockOpen,
  onToggleDock,
  actions,
}: {
  title: string;
  status: TaskStatus;
  meta: ReactNode;
  kind: "task" | "chat";
  tools?: ReactNode;
  chips?: ReactNode;
  dockOpen: boolean;
  onToggleDock: () => void;
  actions: TaskViewActions;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const run = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  return (
    <div className="@container shrink-0 border-b border-line-soft">
      <header className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-2 px-2.5 [grid-template-areas:'back_title_chips_actions'] @max-[1080px]:pb-2.5 @max-[1080px]:[grid-template-areas:'back_title_actions_actions'_'chips_chips_chips_chips']">
        <IconButton
          aria-label="Back to tasks"
          title="Back to tasks"
          onClick={actions.onBack}
          className="[grid-area:back]"
        >
          <ArrowLeft width={15} height={15} strokeWidth={2} />
        </IconButton>
        <div className="flex min-w-0 flex-col gap-0.5 py-2 [grid-area:title]">
          <div className="flex min-w-0 items-center gap-2">
            <EditableText
              label={kind === "chat" ? "Chat name" : "Task name"}
              value={title}
              editing={renaming}
              onEditingChange={setRenaming}
              onSave={actions.onRename}
              className="-ml-1.5 h-5 min-w-0 flex-none rounded-[5px] text-md leading-5 font-medium"
            />
            <StatusPill tone={PILL[status].tone} className="h-5 shrink-0 px-2">
              {PILL[status].label}
            </StatusPill>
          </div>
          <span className="flex min-w-0 items-center gap-[5px] text-2xs whitespace-nowrap text-ink-4">
            {meta}
          </span>
        </div>
        {chips && (
          <div className="flex min-w-0 items-center [grid-area:chips] @max-[1080px]:pl-9">
            {chips}
          </div>
        )}
        <div className="flex shrink-0 items-center justify-end gap-1 [grid-area:actions] @min-[1080px]:ml-3">
          {actions.startBranch && <StartBranchButton action={actions.startBranch} />}
          {tools && <div className="mr-1 flex items-center gap-2">{tools}</div>}
          <IconButton
            aria-label={dockOpen ? "Hide panel" : "Show panel"}
            title={dockOpen ? "Hide panel" : "Show panel"}
            pressed={dockOpen}
            onClick={onToggleDock}
          >
            <PanelRight width={14} height={14} strokeWidth={2} />
          </IconButton>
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
              <MenuItem icon={Minus} onSelect={run(actions.onMinimize)}>
                Minimize
              </MenuItem>
              {actions.onOpenInFinder && (
                <MenuItem icon={FolderOpen} onSelect={run(actions.onOpenInFinder)}>
                  Open in Finder
                </MenuItem>
              )}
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
                {kind === "chat" ? "Close chat" : "Close task"}
              </MenuItem>
            </Menu>
          </AnchoredPopover>
        </div>
      </header>
    </div>
  );
}
