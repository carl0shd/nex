import { useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Bot,
  Ellipsis,
  Minus,
  PanelRight,
  PenLine,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/atoms/button";
import { EditableText } from "@/components/atoms/editable-text";
import { IconButton } from "@/components/atoms/icon-button";
import { StatusPill } from "@/components/atoms/status-pill";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem, MenuSeparator } from "@/components/primitives/menu";
import type { TaskStatus } from "@/components/task/task-header";

const PILL = {
  working: { tone: "green", label: "Working" },
  waiting: { tone: "orange", label: "Needs you" },
  idle: { tone: "neutral", label: "Idle" },
} as const;

export interface HeaderAction {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
}

export interface TaskViewActions {
  onBack: () => void;
  onRename: (title: string) => void;
  onMinimize: () => void;
  onClose: () => void;
  onSaveAsAgent?: () => void;
}

export function TaskViewHeader({
  title,
  status,
  meta,
  kind,
  primary,
  dockOpen,
  onToggleDock,
  actions,
}: {
  title: string;
  status: TaskStatus;
  meta: ReactNode;
  kind: "task" | "chat";
  primary?: HeaderAction;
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
  const Primary = primary?.icon;

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line-soft pr-2.5 pl-2.5">
      <IconButton aria-label="Back to tasks" title="Back to tasks" onClick={actions.onBack}>
        <ArrowLeft width={15} height={15} strokeWidth={2} />
      </IconButton>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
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
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {primary && Primary && (
          <Button size="sm" onClick={primary.onClick}>
            <Primary width={13} height={13} strokeWidth={2} />
            {primary.label}
          </Button>
        )}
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
  );
}
