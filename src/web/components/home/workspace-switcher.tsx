import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Monogram } from "@/components/atoms/entity-chip";
import { GlassPill } from "@/components/home/agent-strip";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem } from "@/components/primitives/menu";
import type { WorkspaceMark } from "@/components/sidebar/types";

export interface SwitcherWorkspace {
  workspace: WorkspaceMark;
  summary: ReactNode;
  tasks: number;
}

function WorkspaceBadge({ workspace }: { workspace: WorkspaceMark }) {
  return (
    <Monogram color={workspace.color} image={workspace.image} icon={workspace.icon}>
      {workspace.name[0]}
    </Monogram>
  );
}

function CurrentWorkspace({ current, chevron }: { current: SwitcherWorkspace; chevron: boolean }) {
  return (
    <GlassPill className="pl-1.5">
      <WorkspaceBadge workspace={current.workspace} />
      <span
        title={current.workspace.name}
        className="max-w-[240px] truncate text-xs font-medium text-ink"
      >
        {current.workspace.name}
      </span>
      {current.summary}
      {chevron && (
        <ChevronDown width={13} height={13} strokeWidth={2} className="-ml-1 shrink-0 text-ink-4" />
      )}
    </GlassPill>
  );
}

export function WorkspaceSwitcher({
  workspaces,
  currentId,
  onPick,
}: {
  workspaces: readonly SwitcherWorkspace[];
  currentId: string;
  onPick: (workspaceId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = workspaces.find((item) => item.workspace.id === currentId) ?? workspaces[0];
  if (!current) return null;
  if (workspaces.length < 2) return <CurrentWorkspace current={current} chevron={false} />;

  return (
    <AnchoredPopover
      open={open}
      onOpenChange={setOpen}
      side="bottom"
      trigger={
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="interactive press-wide flex cursor-pointer rounded-full select-none"
        >
          <CurrentWorkspace current={current} chevron />
        </button>
      }
    >
      <Menu width={260}>
        {workspaces.map(({ workspace, tasks }) => (
          <MenuItem
            key={workspace.id}
            leading={<WorkspaceBadge workspace={workspace} />}
            meta={<span className="tabular-nums">{tasks}</span>}
            checked={workspace.id === current.workspace.id}
            onSelect={() => {
              setOpen(false);
              onPick(workspace.id);
            }}
          >
            {workspace.name}
          </MenuItem>
        ))}
      </Menu>
    </AnchoredPopover>
  );
}
