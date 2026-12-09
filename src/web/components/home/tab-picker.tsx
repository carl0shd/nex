import { Plus } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/atoms/icon-button";
import { TaskStatusDot, type TaskTab } from "@/components/home/task-tabs";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/primitives/menu";
import { shortcutLabel } from "@/lib/app-shortcuts";

function TabRows({
  label,
  tabs,
  activeId,
  onPick,
}: {
  label: string;
  tabs: readonly TaskTab[];
  activeId?: string;
  onPick: (id: string) => void;
}) {
  if (tabs.length === 0) return null;
  return (
    <>
      <MenuSeparator />
      <MenuLabel>{label}</MenuLabel>
      {tabs.map((tab) => (
        <MenuItem
          key={tab.id}
          leading={<TaskStatusDot status={tab.status} className="mx-1" />}
          checked={tab.id === activeId}
          onSelect={() => onPick(tab.id)}
        >
          {tab.name}
        </MenuItem>
      ))}
    </>
  );
}

export function TabPicker({
  open: openTabs,
  activeId,
  closed,
  onOpen,
  onNew,
}: {
  open: readonly TaskTab[];
  activeId: string;
  closed: readonly TaskTab[];
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [open, setOpen] = useState(false);
  const pick = (run: () => void) => {
    setOpen(false);
    run();
  };
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={setOpen}
      side="bottom"
      align="end"
      className="shrink-0"
      trigger={
        <IconButton
          size="sm"
          aria-label="Open a task"
          aria-haspopup="menu"
          aria-expanded={open}
          pressed={open}
          onClick={() => setOpen(!open)}
          className="bg-surface-glass shadow-hairline backdrop-blur-[28px] backdrop-saturate-[1.2]"
        >
          <Plus width={14} height={14} strokeWidth={2} />
        </IconButton>
      }
    >
      <Menu width={280} maxHeight={360}>
        <MenuItem icon={Plus} meta={shortcutLabel("new-task")} onSelect={() => pick(onNew)}>
          New conversation
        </MenuItem>
        <TabRows
          label="Open"
          tabs={openTabs}
          activeId={activeId}
          onPick={(id) => pick(() => onOpen(id))}
        />
        <TabRows label="Minimized" tabs={closed} onPick={(id) => pick(() => onOpen(id))} />
      </Menu>
    </AnchoredPopover>
  );
}
