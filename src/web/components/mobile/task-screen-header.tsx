import type { ReactNode } from "react";
import { ArrowLeft, Ellipsis } from "lucide-react";
import { IconButton } from "@/components/atoms/icon-button";
import type { TaskStatus } from "@/components/task/task-header";
import { TaskStatusPill } from "@/components/task-view/task-view-header";

export function TaskScreenHeader({
  title,
  status,
  meta,
  onBack,
  onMore,
  moreOpen = false,
}: {
  title: string;
  status: TaskStatus;
  meta: ReactNode;
  onBack: () => void;
  onMore?: () => void;
  moreOpen?: boolean;
}) {
  return (
    <header className="flex min-h-14 shrink-0 items-center gap-1.5 px-2 pt-3 pb-1">
      <IconButton aria-label="Back" onClick={onBack} className="size-10 text-ink-2">
        <ArrowLeft width={20} height={20} strokeWidth={2} />
      </IconButton>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <h1
            className="truncate text-lg leading-6 font-semibold tracking-[-0.01em] text-ink"
            title={title}
          >
            {title}
          </h1>
          <TaskStatusPill status={status} className="h-5 shrink-0 text-2xs" />
        </span>
        <span className="flex min-w-0 items-center gap-[5px] text-xs whitespace-nowrap text-ink-4">
          {meta}
        </span>
      </div>
      {onMore && (
        <IconButton
          aria-label="Actions"
          pressed={moreOpen}
          onClick={onMore}
          className="size-10 text-ink-2"
        >
          <Ellipsis width={20} height={20} strokeWidth={2} />
        </IconButton>
      )}
    </header>
  );
}
