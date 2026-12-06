import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Monogram } from "@/components/atoms/entity-chip";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem } from "@/components/primitives/menu";
import type { WorkspaceIconName } from "@/lib/workspace-icons";
import { cn } from "@/lib/utils";

export interface PillWorkspace {
  id: string;
  name: string;
  color: string;
  image?: string;
  icon?: WorkspaceIconName;
}

function WorkspaceName({ workspace }: { workspace: PillWorkspace }) {
  return (
    <>
      <Monogram size="xs" color={workspace.color} image={workspace.image} icon={workspace.icon}>
        {workspace.name[0]}
      </Monogram>
      <span title={workspace.name} className="min-w-0 truncate">
        {workspace.name}
      </span>
    </>
  );
}

export function WorkspacePill({
  workspaces,
  value,
  onChange,
}: {
  workspaces: readonly PillWorkspace[];
  value: string;
  onChange?: (workspaceId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = workspaces.find((workspace) => workspace.id === value);
  if (!current) return null;
  const pickable = Boolean(onChange) && workspaces.length > 1;
  const label = "flex h-7 max-w-[200px] min-w-0 items-center gap-1.5 rounded-full text-xs";
  if (!pickable) {
    return (
      <span className={cn(label, "px-1 text-ink-3")}>
        <WorkspaceName workspace={current} />
      </span>
    );
  }
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={setOpen}
      side="bottom"
      align="end"
      strategy="fixed"
      className="min-w-0"
      trigger={
        <button
          type="button"
          aria-label="Workspace"
          aria-expanded={open}
          onClick={() => setOpen((next) => !next)}
          className={cn(
            label,
            "interactive press-wide cursor-pointer pr-2 pl-2 text-ink-2 shadow-[inset_0_0_0_1px_var(--line-chip)] select-none hover:bg-hover",
            open && "bg-hover-2",
          )}
        >
          <WorkspaceName workspace={current} />
          <ChevronDown width={10} height={10} strokeWidth={2.5} className="shrink-0 text-ink-4" />
        </button>
      }
    >
      <Menu width={220}>
        {workspaces.map((workspace) => (
          <MenuItem
            key={workspace.id}
            checked={workspace.id === value}
            onSelect={() => {
              onChange?.(workspace.id);
              setOpen(false);
            }}
          >
            <span className="flex min-w-0 items-center gap-2">
              <WorkspaceName workspace={workspace} />
            </span>
          </MenuItem>
        ))}
      </Menu>
    </AnchoredPopover>
  );
}
