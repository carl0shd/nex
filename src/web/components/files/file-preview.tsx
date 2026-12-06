import { useMemo, type ReactNode } from "react";
import { ExternalLink, FolderOpen } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { Spinner } from "@/components/atoms/spinner";
import { FileIcon } from "@/components/files/file-icon";
import { fileExtension, fileKind, fileName } from "@/components/files/file-kind";
import { CodeBlock } from "@/components/task/markdown";
import { MarkdownText } from "@/components/task/markdown-text";
import type { FilePreviewState } from "@/hooks/use-session-files";
import { codeTokens } from "@/lib/code-tokens";
import { cn } from "@/lib/utils";

const TRUNCATED = "Showing the first 256 KB";

function PreviewCard({
  path,
  meta,
  children,
  className,
}: {
  path: string;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-field bg-inset shadow-[inset_0_0_0_1px_var(--line)]",
        className,
      )}
    >
      <div className="flex h-[34px] shrink-0 items-center gap-2 border-b border-line px-3">
        <FileIcon path={path} />
        <span title={path} className="min-w-0 truncate font-mono text-2xs text-ink">
          {fileName(path)}
        </span>
        {meta && <span className="ml-auto shrink-0 text-2xs text-ink-4">{meta}</span>}
      </div>
      {children}
    </div>
  );
}

function PreviewMessage({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-8 text-center">
      {children}
    </div>
  );
}

function TextPreview({
  path,
  text,
  truncated,
}: {
  path: string;
  text: string;
  truncated: boolean;
}) {
  const language = fileExtension(path);
  const lines = useMemo(() => codeTokens(text, language), [text, language]);
  return (
    <div className="quiet-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
      <CodeBlock file={fileName(path)} language={language || "text"} lines={lines} />
      {truncated && <span className="px-1 text-2xs text-ink-4">{TRUNCATED}</span>}
    </div>
  );
}

export function FilePreview({
  path,
  state,
  onOpen,
  onReveal,
  className,
}: {
  path: string;
  state: FilePreviewState;
  onOpen: () => void;
  onReveal: () => void;
  className?: string;
}) {
  if (state.status === "loading") {
    return (
      <PreviewCard path={path} className={className}>
        <PreviewMessage>
          <Spinner />
        </PreviewMessage>
      </PreviewCard>
    );
  }
  if (state.status === "failed") {
    return (
      <PreviewCard path={path} className={className}>
        <PreviewMessage>
          <span className="text-sm text-ink-3">{state.message}</span>
        </PreviewMessage>
      </PreviewCard>
    );
  }
  const { preview } = state;
  if (preview.kind === "text" && fileKind(path) !== "markdown") {
    return (
      <div className={cn("flex min-h-0 flex-col", className)}>
        <TextPreview path={path} text={preview.text} truncated={preview.truncated} />
      </div>
    );
  }
  if (preview.kind === "text") {
    return (
      <PreviewCard
        path={path}
        meta={preview.truncated ? TRUNCATED : "Preview"}
        className={className}
      >
        <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-[18px] pt-4 pb-[18px] text-sm text-ink-2 select-text">
          <MarkdownText text={preview.text} />
        </div>
      </PreviewCard>
    );
  }
  if (preview.kind === "image") {
    return (
      <PreviewCard path={path} meta="Preview" className={className}>
        <div className="flex min-h-0 flex-1 items-center justify-center p-4">
          <img
            src={preview.url}
            alt={fileName(path)}
            draggable={false}
            className="max-h-full max-w-full rounded-control object-contain"
          />
        </div>
      </PreviewCard>
    );
  }
  return (
    <PreviewCard path={path} className={className}>
      <PreviewMessage>
        <FileIcon path={path} className="size-[22px]" />
        <span className="text-sm text-ink-3">Nex can’t preview this kind of file</span>
        <span className="flex items-center gap-1.5">
          <Button size="sm" onClick={onOpen}>
            <ExternalLink width={12} height={12} strokeWidth={2} />
            Open
          </Button>
          <Button size="sm" onClick={onReveal}>
            <FolderOpen width={12} height={12} strokeWidth={2} />
            Open in Finder
          </Button>
        </span>
      </PreviewMessage>
    </PreviewCard>
  );
}
