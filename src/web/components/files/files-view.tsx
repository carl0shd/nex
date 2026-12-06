import type { ReactNode } from "react";
import { FolderOpen } from "lucide-react";
import type { SessionFile } from "@native/chats/types";
import { Button } from "@/components/atoms/button";
import { Spinner } from "@/components/atoms/spinner";
import { filesLabel } from "@/components/files/file-kind";
import { FileList } from "@/components/files/file-list";
import { cn } from "@/lib/utils";

export type FilesLayout = "stack" | "split";

function OpenFolderButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="quiet" size="xs" onClick={onClick}>
      <FolderOpen width={12} height={12} strokeWidth={2} />
      Open in Finder
    </Button>
  );
}

export function NoFiles({ onOpenFolder }: { onOpenFolder: () => void }) {
  return (
    <div className="enter-step flex flex-1 flex-col items-center justify-center gap-1.5 px-6 text-center">
      <FolderOpen width={22} height={22} strokeWidth={1.75} className="mb-1.5 text-ink-4" />
      <span className="text-sm text-ink-3">No files yet</span>
      <span className="text-xs text-ink-4">What Claude makes for this chat shows up here.</span>
      <span className="mt-2">
        <OpenFolderButton onClick={onOpenFolder} />
      </span>
    </div>
  );
}

export function FilesView({
  files,
  selected,
  onSelect,
  now,
  preview,
  onOpenFolder,
  layout,
}: {
  files: readonly SessionFile[] | null;
  selected: string | null;
  onSelect: (path: string) => void;
  now: number;
  preview: ReactNode;
  onOpenFolder: () => void;
  layout: FilesLayout;
}) {
  if (!files) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner />
      </div>
    );
  }
  if (files.length === 0 && !preview) return <NoFiles onOpenFolder={onOpenFolder} />;
  const header = (
    <div className="flex h-7 shrink-0 items-center gap-2 pl-1.5">
      <span className="text-xs text-ink-3 tabular-nums">{filesLabel(files.length)}</span>
      <span className="ml-auto">
        <OpenFolderButton onClick={onOpenFolder} />
      </span>
    </div>
  );
  const list = (
    <FileList
      files={files}
      selected={selected}
      onSelect={onSelect}
      now={now}
      className={cn(
        "quiet-scroll shrink-0 overflow-y-auto",
        layout === "stack" ? "max-h-[40%]" : "min-h-0 flex-1",
      )}
    />
  );
  if (layout === "split") {
    return (
      <div className="flex min-h-0 flex-1">
        <nav
          aria-label="Files"
          className="flex w-[260px] shrink-0 flex-col gap-1 border-r border-line-soft px-2 py-2.5"
        >
          {header}
          {list}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col p-3">{preview}</div>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 px-2.5 pt-1 pb-2.5">
      {header}
      {list}
      {preview}
    </div>
  );
}
