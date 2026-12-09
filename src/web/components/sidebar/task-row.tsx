import { useState, type ReactNode } from "react";
import { GalleryHorizontalEnd, Globe, Maximize2, Minimize2, X } from "lucide-react";
import { Orbit } from "@/components/atoms/orbit";
import { StatusDot } from "@/components/atoms/status-dot";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { Menu, MenuItem, MenuSeparator } from "@/components/primitives/menu";
import { cn } from "@/lib/utils";
import type { SidebarTask } from "@/components/sidebar/types";

const DOT = { running: "green", waiting: "orange", idle: "idle" } as const;

export function TaskRow({
  task,
  active = false,
  dim = false,
  closeLabel = "Close task",
  trailing,
  onClick,
  onFocus,
  onMinimize,
  onClose,
}: {
  task: SidebarTask;
  active?: boolean;
  dim?: boolean;
  closeLabel?: string;
  trailing?: ReactNode;
  onClick?: () => void;
  onFocus?: () => void;
  onMinimize?: (minimized: boolean) => void;
  onClose?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const waiting = task.status === "waiting";
  const minimized = Boolean(task.minimized) || dim;
  const hasMenu = Boolean(onMinimize || onClose || onFocus);
  const row = (
    <button
      type="button"
      onClick={onClick}
      onContextMenu={(event) => {
        if (!hasMenu) return;
        event.preventDefault();
        setMenuOpen(true);
      }}
      data-menu-row
      className={cn(
        "interactive press-wide relative flex h-[30px] w-full cursor-pointer items-center gap-[9px] rounded-control px-2 text-left select-none",
        active ? "bg-surface shadow-tab" : waiting && "bg-orange-tint/70",
      )}
    >
      <StatusDot tone={DOT[task.status]} />
      <span
        title={task.title}
        className={cn(
          "flex-1 truncate text-sm",
          active
            ? "text-ink"
            : minimized && !waiting
              ? "text-ink-4"
              : task.status === "idle"
                ? "text-ink-3"
                : "text-ink-2",
        )}
      >
        {task.title}
      </span>
      {task.env === "starting" && <Orbit size="sm" />}
      {(task.env === "running" || task.env === "down") && (
        <Globe
          width={12}
          height={12}
          strokeWidth={2}
          aria-label={task.env === "running" ? "Environment running" : "Environment down"}
          className={cn("shrink-0", task.env === "running" ? "text-green" : "text-red")}
        />
      )}
      {trailing}
    </button>
  );
  if (!hasMenu) return row;
  return (
    <TaskMenu
      open={menuOpen}
      onOpenChange={setMenuOpen}
      minimized={Boolean(task.minimized)}
      closeLabel={closeLabel}
      onFocus={onFocus}
      onMinimize={onMinimize}
      onClose={onClose}
      trigger={row}
    />
  );
}

export function TaskMenu({
  open,
  onOpenChange,
  minimized,
  closeLabel,
  side = "bottom",
  onFocus,
  onMinimize,
  onClose,
  trigger,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  minimized: boolean;
  closeLabel: string;
  side?: "bottom" | "right";
  onFocus?: () => void;
  onMinimize?: (minimized: boolean) => void;
  onClose?: () => void;
  trigger: ReactNode;
}) {
  const run = (action?: () => void) => () => {
    onOpenChange(false);
    action?.();
  };
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={onOpenChange}
      align="end"
      side={side}
      strategy="fixed"
      trigger={trigger}
    >
      <Menu width={200} origin={side === "right" ? "bottom left" : "top"}>
        {onFocus && (
          <MenuItem icon={Maximize2} onSelect={run(onFocus)}>
            Open in focus
          </MenuItem>
        )}
        {onMinimize &&
          (minimized ? (
            <MenuItem icon={GalleryHorizontalEnd} onSelect={run(() => onMinimize(false))}>
              Show in Tasks
            </MenuItem>
          ) : (
            <MenuItem icon={Minimize2} onSelect={run(() => onMinimize(true))}>
              Minimize
            </MenuItem>
          ))}
        {(onMinimize || onFocus) && onClose && <MenuSeparator />}
        {onClose && (
          <MenuItem icon={X} danger onSelect={run(onClose)}>
            {closeLabel}
          </MenuItem>
        )}
      </Menu>
    </AnchoredPopover>
  );
}
