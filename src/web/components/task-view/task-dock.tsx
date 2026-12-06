import type { ReactNode } from "react";
import { Globe, Maximize2, MessageSquare, X } from "lucide-react";
import { IconButton } from "@/components/atoms/icon-button";
import { Tabs, type TabItem } from "@/components/atoms/tabs";
import { DiffStat } from "@/components/task/task-tab-bar";
import type { DockTab } from "@/lib/dock";
import { cn } from "@/lib/utils";

export type { DockTab } from "@/lib/dock";

function tabLabel(
  tab: DockTab,
  diff: { added: number; removed: number },
  fileCount: number | null,
): ReactNode {
  switch (tab) {
    case "changes":
      return (
        <>
          Changes <DiffStat {...diff} />
        </>
      );
    case "files":
      return (
        <>
          Files
          {fileCount !== null && fileCount > 0 && (
            <span className="text-2xs text-ink-3 tabular-nums">{fileCount}</span>
          )}
        </>
      );
    case "browser":
      return (
        <>
          <Globe width={12} height={12} strokeWidth={2} />
          Browser
        </>
      );
    case "shell":
      return "Shell";
    case "notes":
      return "Notes";
  }
}

export function TaskDock({
  tabs,
  tab,
  onTabChange,
  diff,
  fileCount,
  expanded,
  onExpandedChange,
  onClose,
  children,
  className,
}: {
  tabs: readonly DockTab[];
  tab: DockTab;
  onTabChange: (tab: DockTab) => void;
  diff: { added: number; removed: number };
  fileCount: number | null;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const items: TabItem<DockTab>[] = tabs.map((value) => ({
    value,
    label: tabLabel(value, diff, fileCount),
  }));
  return (
    <aside className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div
        className={cn(
          "flex h-12 shrink-0 items-center gap-1.5 border-b px-2.5 transition-colors duration-200",
          expanded ? "border-line-soft" : "border-transparent",
        )}
      >
        <Tabs value={tab} onChange={onTabChange} items={items} />
        <span className="ml-auto flex items-center">
          {expanded ? (
            <IconButton
              size="sm"
              pressed
              aria-label="Show chat"
              title="Show chat"
              onClick={() => onExpandedChange(false)}
            >
              <MessageSquare width={13} height={13} strokeWidth={2} />
            </IconButton>
          ) : (
            <IconButton
              size="sm"
              aria-label="Expand panel"
              title="Expand panel"
              onClick={() => onExpandedChange(true)}
            >
              <Maximize2 width={13} height={13} strokeWidth={2} />
            </IconButton>
          )}
          <IconButton size="sm" aria-label="Close panel" title="Close panel" onClick={onClose}>
            <X width={14} height={14} strokeWidth={2} />
          </IconButton>
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
    </aside>
  );
}
