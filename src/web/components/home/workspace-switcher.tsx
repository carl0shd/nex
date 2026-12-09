import { ChevronDown, Layers } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Monogram } from "@/components/atoms/entity-chip";
import { GlassPill } from "@/components/home/agent-strip";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem, MenuSeparator } from "@/components/primitives/menu";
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

const ALL_LABEL = "All workspaces";

function AllBadge() {
  return (
    <span className="flex size-[18px] shrink-0 items-center justify-center rounded-[5px] bg-hover-2 text-ink-2">
      <Layers width={11} height={11} strokeWidth={2.25} aria-hidden />
    </span>
  );
}

function CurrentWorkspace({
  current,
  chevron,
}: {
  current: SwitcherWorkspace | null;
  chevron: boolean;
}) {
  return (
    <GlassPill className="pl-1.5">
      {current ? <WorkspaceBadge workspace={current.workspace} /> : <AllBadge />}
      <span
        title={current?.workspace.name ?? ALL_LABEL}
        className="max-w-[240px] truncate text-xs font-medium text-ink"
      >
        {current?.workspace.name ?? ALL_LABEL}
      </span>
      {current?.summary}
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
  currentId: string | null;
  onPick: (workspaceId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const only = workspaces.length === 1 ? workspaces[0] : undefined;
  if (only) return <CurrentWorkspace current={only} chevron={false} />;
  if (workspaces.length === 0) return null;
  const current = workspaces.find((item) => item.workspace.id === currentId) ?? null;
  const pick = (workspaceId: string | null) => {
    setOpen(false);
    onPick(workspaceId);
  };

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
        <MenuItem
          leading={<AllBadge />}
          meta={
            <span className="tabular-nums">
              {workspaces.reduce((sum, item) => sum + item.tasks, 0)}
            </span>
          }
          checked={current === null}
          onSelect={() => pick(null)}
        >
          {ALL_LABEL}
        </MenuItem>
        <MenuSeparator />
        {workspaces.map(({ workspace, tasks }) => (
          <MenuItem
            key={workspace.id}
            leading={<WorkspaceBadge workspace={workspace} />}
            meta={<span className="tabular-nums">{tasks}</span>}
            checked={workspace.id === current?.workspace.id}
            onSelect={() => pick(workspace.id)}
          >
            {workspace.name}
          </MenuItem>
        ))}
      </Menu>
    </AnchoredPopover>
  );
}
