import { X } from "lucide-react";
import { useRef, type CSSProperties } from "react";
import { Monogram } from "@/components/atoms/entity-chip";
import { SideScroll } from "@/components/atoms/side-scroll";
import { StatusDot, type DotTone } from "@/components/atoms/status-dot";
import type { SidebarTaskStatus, WorkspaceMark } from "@/components/sidebar/types";
import { useSlidingThumb } from "@/hooks/use-sliding-thumb";
import { useStripDrag, type DragTargets } from "@/hooks/use-strip-drag";
import { cn } from "@/lib/utils";

export interface TaskTab {
  id: string;
  name: string;
  status: SidebarTaskStatus;
  workspace?: WorkspaceMark;
}

const TONE: Record<SidebarTaskStatus, DotTone> = {
  running: "green",
  waiting: "orange",
  idle: "idle",
};

export function TaskStatusDot({
  status,
  className,
}: {
  status: SidebarTaskStatus;
  className?: string;
}) {
  return <StatusDot tone={TONE[status]} className={className} />;
}

const TAB_DRAG: DragTargets = {
  item: "data-tab-id",
  handle: "[data-tab-id]",
  ignore: "[data-tab-close]",
};

function TaskTabItem({
  tab,
  active,
  lifted,
  style,
  onSelect,
  onClose,
}: {
  tab: TaskTab;
  active: boolean;
  lifted: boolean;
  style?: CSSProperties;
  onSelect: () => void;
  onClose: () => void;
}) {
  return (
    <div
      data-thumb-item
      data-tab-id={tab.id}
      data-scroll-focus={active || undefined}
      style={style}
      className={cn(
        "group/tab relative flex h-6 w-[200px] shrink-0 rounded-full",
        lifted && "bg-surface-raised shadow-tab",
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={active}
        title={tab.name}
        onClick={onSelect}
        className={cn(
          "interactive press-wide flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-full pr-7 pl-3 text-xs font-medium select-none",
          active ? "text-ink" : "text-ink-3 hover:text-ink-2",
        )}
      >
        <TaskStatusDot status={tab.status} />
        {tab.workspace && (
          <Monogram
            size="xs"
            color={tab.workspace.color}
            image={tab.workspace.image}
            icon={tab.workspace.icon}
          >
            {tab.workspace.name[0]}
          </Monogram>
        )}
        <span className="truncate">{tab.name}</span>
      </button>
      <button
        type="button"
        aria-label={`Minimize ${tab.name}`}
        data-tab-close
        title="Minimize"
        onClick={onClose}
        className={cn(
          "interactive press absolute top-0.5 right-0.5 flex size-5 cursor-pointer items-center justify-center rounded-full text-ink-4 transition-opacity select-none hover:bg-hover hover:text-ink focus-visible:opacity-100",
          active ? "opacity-100" : "opacity-0 group-hover/tab:opacity-100",
        )}
      >
        <X width={12} height={12} strokeWidth={2} />
      </button>
    </div>
  );
}

export function TaskTabs({
  tabs,
  activeId,
  onSelect,
  onClose,
  onReorder,
}: {
  tabs: readonly TaskTab[];
  activeId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onReorder?: (ids: string[]) => void;
}) {
  const { containerRef, thumbRef } = useSlidingThumb<HTMLDivElement, HTMLSpanElement>(
    tabs.findIndex((tab) => tab.id === activeId),
  );
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { dragging, onPointerDown, itemStyle } = useStripDrag(
    scrollerRef,
    tabs.map((tab) => tab.id),
    onReorder,
    TAB_DRAG,
  );
  return (
    <div className="flex max-w-full min-w-0 overflow-hidden rounded-full bg-surface-glass shadow-hairline backdrop-blur-[28px] backdrop-saturate-[1.2]">
      <SideScroll focusKey={activeId} scrollerRef={scrollerRef}>
        <div
          ref={containerRef}
          role="tablist"
          onPointerDown={onPointerDown}
          className="relative flex gap-0.5 p-0.5"
        >
          <span
            ref={thumbRef}
            aria-hidden
            className={cn(
              "glide-thumb absolute inset-y-0.5 rounded-full bg-surface-raised opacity-0 shadow-tab",
              dragging && "invisible",
            )}
          />
          {tabs.map((tab, index) => (
            <TaskTabItem
              key={tab.id}
              tab={tab}
              active={tab.id === activeId}
              lifted={dragging && tab.id === activeId}
              style={itemStyle(index)}
              onSelect={() => onSelect(tab.id)}
              onClose={() => onClose(tab.id)}
            />
          ))}
        </div>
      </SideScroll>
    </div>
  );
}
