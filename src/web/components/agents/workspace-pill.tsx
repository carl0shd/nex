import { useState } from "react";
import { WorkspaceMonogram, type MonogramWorkspace } from "@/components/atoms/entity-chip";
import { FieldPill } from "@/components/new-task/field-pill";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem } from "@/components/primitives/menu";

export interface PillWorkspace extends MonogramWorkspace {
  id: string;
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
  if (!onChange || workspaces.length < 2) {
    return (
      <span className="flex h-7 max-w-[200px] min-w-0 items-center gap-1.5 px-1 text-xs text-ink-3">
        <WorkspaceMonogram workspace={current} size="xs" />
        <span title={current.name} className="min-w-0 truncate">
          {current.name}
        </span>
      </span>
    );
  }
  const pill = (
    <FieldPill
      icon={<WorkspaceMonogram workspace={current} size="xs" />}
      label={current.name}
      open={open}
      shrink
      onClick={() => setOpen((next) => !next)}
    />
  );
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={setOpen}
      side="bottom"
      align="end"
      strategy="fixed"
      className="min-w-0"
      trigger={pill}
    >
      <Menu width={220}>
        {workspaces.map((workspace) => (
          <MenuItem
            key={workspace.id}
            checked={workspace.id === value}
            onSelect={() => {
              onChange(workspace.id);
              setOpen(false);
            }}
          >
            <span className="flex min-w-0 items-center gap-2">
              <WorkspaceMonogram workspace={workspace} size="xs" />
              <span title={workspace.name} className="min-w-0 truncate">
                {workspace.name}
              </span>
            </span>
          </MenuItem>
        ))}
      </Menu>
    </AnchoredPopover>
  );
}
