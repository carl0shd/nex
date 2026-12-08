import { useState } from "react";
import type { SessionFile } from "@native/chats/types";
import { FilePreview } from "@/components/files/file-preview";
import { joinPath, parentFolder, pickFile, relativeTo } from "@/components/files/file-kind";
import { FilesView, type FilesLayout } from "@/components/files/files-view";
import { useNow } from "@/hooks/use-now";
import { useSessionFilePreview } from "@/hooks/use-session-files";
import { notifyCompact } from "@/lib/notify";
import { filesFolder } from "@/lib/session-place";
import { useWorkspaceStore } from "@/stores/workspace.store";

const open = (path: string) =>
  void window.api.openInFinder(path).then((opened) => {
    if (!opened) notifyCompact({ tone: "red", title: "Couldn’t open it" });
  });

export function AppSessionFiles({
  sessionId,
  files,
  layout,
}: {
  sessionId: string;
  files: readonly SessionFile[] | null;
  layout: FilesLayout;
}) {
  const folder = useWorkspaceStore((s) => {
    const session = s.sessions.find((item) => item.id === sessionId);
    return session ? filesFolder(session) : "";
  });
  const request = useWorkspaceStore((s) =>
    s.fileRequest?.sessionId === sessionId && !s.fileRequest.diff ? s.fileRequest : null,
  );
  const now = useNow(30_000);
  const [chosen, setChosen] = useState<{ path: string; after: number } | null>(null);
  const requested =
    request && (chosen?.after ?? -1) < request.request ? relativeTo(folder, request.path) : null;
  const paths = (files ?? []).map((file) => file.path);
  const selected = pickFile(paths, requested, chosen?.path ?? null);
  const version = files?.find((file) => file.path === selected)?.modifiedAt ?? 0;
  const preview = useSessionFilePreview(sessionId, selected, version);
  const absolute = selected ? joinPath(folder, selected) : folder;

  return (
    <FilesView
      files={files}
      selected={selected}
      onSelect={(path) => setChosen({ path, after: request?.request ?? 0 })}
      now={now}
      layout={layout}
      onOpenFolder={() => open(folder)}
      preview={
        selected && (
          <FilePreview
            path={selected}
            state={preview}
            onOpen={() => open(absolute)}
            onReveal={() => open(parentFolder(absolute))}
            className={layout === "stack" ? "flex-1" : "min-h-0 flex-1"}
          />
        )
      }
    />
  );
}
