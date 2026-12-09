import type { FileDiffMetadata } from "@pierre/diffs";
import { ChevronDown } from "lucide-react";
import { DiffStat } from "@/components/task/task-tab-bar";
import { StatusMark } from "@/components/changes/status-mark";
import { cn } from "@/lib/utils";
import type { OmittedFile } from "@native/git/patch-trim";

export type ChangeStatus = "M" | "A" | "D";

export interface ChangedFile {
  path: string;
  status: ChangeStatus;
  added: number;
  removed: number;
  diff: FileDiffMetadata;
  version?: number;
  omitted?: OmittedFile["reason"];
}

const OMITTED = {
  size: "Too large to show",
  budget: "Too many changes to show",
};

export type DiffLayout = "unified" | "split";

const STATUS = {
  M: { tone: "text-orange", word: "modified", badge: "bg-blue-tint text-blue" },
  A: { tone: "text-green", word: "added", badge: "bg-green-tint text-green" },
  D: { tone: "text-red", word: "deleted", badge: "bg-red-tint text-red" },
} as const;

export function StatusLetter({ status }: { status: ChangeStatus }) {
  return <StatusMark status={status} />;
}

export function StatusBadge({ status }: { status: ChangeStatus }) {
  return (
    <span className={cn("rounded-[4px] px-1.5 py-px font-mono text-3xs", STATUS[status].badge)}>
      {STATUS[status].word}
    </span>
  );
}

export function FilePath({
  path,
  dimFolder = true,
  className,
}: {
  path: string;
  dimFolder?: boolean;
  className?: string;
}) {
  const slash = path.lastIndexOf("/");
  return (
    <span className={cn("truncate font-mono text-xs", className)}>
      <span className={dimFolder ? "text-ink-4" : "text-ink"}>{path.slice(0, slash + 1)}</span>
      <span className="text-ink">{path.slice(slash + 1)}</span>
    </span>
  );
}

export function DiffFileHeader({
  file,
  expanded,
  onToggle,
  variant = "card",
}: {
  file: ChangedFile;
  expanded: boolean;
  onToggle?: () => void;
  variant?: "card" | "panel";
}) {
  const panel = variant === "panel";
  const omitted = file.omitted !== undefined;
  return (
    <button
      data-diff-path={file.path}
      type="button"
      aria-expanded={expanded}
      aria-disabled={omitted || undefined}
      onClick={omitted ? undefined : onToggle}
      className={cn(
        "flex w-full items-center gap-2 bg-surface px-2.5 text-left select-none",
        !omitted && "interactive cursor-pointer hover:bg-surface-raised",
        panel ? "h-11 px-3.5" : "h-9",
        "border-b",
        expanded
          ? "rounded-t-field border-line shadow-[inset_0_1px_0_var(--line-strong),inset_1px_0_0_var(--line-strong),inset_-1px_0_0_var(--line-strong)]"
          : "rounded-field border-transparent outline-1 -outline-offset-1 outline-line-strong",
      )}
    >
      <ChevronDown
        width={11}
        height={11}
        strokeWidth={2.25}
        className={cn(
          "shrink-0 text-ink-4 transition-[rotate] duration-200 ease-out-strong",
          !expanded && "-rotate-90",
          omitted && "invisible",
        )}
      />
      {panel ? <StatusBadge status={file.status} /> : <StatusLetter status={file.status} />}
      <FilePath path={file.path} dimFolder={!panel} className={panel ? "text-sm" : undefined} />
      {file.omitted && (
        <span className="ml-auto shrink-0 text-2xs text-ink-4">{OMITTED[file.omitted]}</span>
      )}
      <DiffStat
        added={file.added}
        removed={file.removed}
        zeros={false}
        className={cn("shrink-0 text-2xs", !omitted && "ml-auto")}
      />
    </button>
  );
}
