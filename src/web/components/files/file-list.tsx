import type { SessionFile } from "@native/chats/types";
import { Spinner } from "@/components/atoms/spinner";
import { FilePath } from "@/components/changes/diff-file";
import { FileIcon } from "@/components/files/file-icon";
import GlideMenu from "@/components/primitives/glide-menu";
import { formatFileSize } from "@/lib/file-size";
import { relativeTime } from "@/lib/relative-time";
import { cn } from "@/lib/utils";

export function FileList({
  files,
  selected,
  onSelect,
  now,
  className,
}: {
  files: readonly SessionFile[];
  selected: string | null;
  onSelect: (path: string) => void;
  now: number;
  className?: string;
}) {
  return (
    <GlideMenu role="listbox" className={cn("flex flex-col gap-px", className)}>
      {files.map((file) => (
        <button
          key={file.path}
          type="button"
          role="option"
          aria-selected={file.path === selected}
          data-menu-row
          title={file.path}
          onClick={() => onSelect(file.path)}
          className={cn(
            "interactive press-wide relative flex h-[30px] w-full shrink-0 cursor-pointer items-center gap-2 rounded-control px-2 text-left select-none",
            file.path === selected && "bg-surface-raised shadow-tab",
          )}
        >
          <FileIcon path={file.path} />
          <FilePath path={file.path} className="min-w-0 flex-1 text-2xs" />
          {file.writing ? (
            <span className="flex shrink-0 items-center gap-1.5 text-3xs text-ink-3">
              <Spinner className="size-2.5" />
              writing…
            </span>
          ) : (
            <span className="shrink-0 text-3xs whitespace-nowrap text-ink-4 tabular-nums">
              {formatFileSize(file.size)} · {relativeTime(file.modifiedAt, now)}
            </span>
          )}
        </button>
      ))}
    </GlideMenu>
  );
}
