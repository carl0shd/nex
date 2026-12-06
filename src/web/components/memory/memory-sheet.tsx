import { useEffect, useRef, useState } from "react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { Brain, MessageSquare, Trash2, X } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { IconButton } from "@/components/atoms/icon-button";
import { Shimmer } from "@/components/atoms/shimmer";
import { StatusDot } from "@/components/atoms/status-dot";
import GlideMenu from "@/components/primitives/glide-menu";
import { MarkdownText } from "@/components/task/markdown-text";

export interface MemoryUse {
  id: string;
  title: string;
  kind: "chat" | "task";
  when: string;
  onOpen?: () => void;
}

export interface MemorySheetContent {
  source: string;
  title: string;
  meta: string;
  body: string;
  usedIn: readonly MemoryUse[];
}

function UsedInRow({ use }: { use: MemoryUse }) {
  return (
    <button
      type="button"
      data-menu-row
      disabled={!use.onOpen}
      onClick={use.onOpen}
      className="interactive press-wide relative -mx-2 flex h-[30px] w-[calc(100%+16px)] min-w-0 cursor-pointer items-center gap-[9px] rounded-control px-2 text-left text-sm text-ink-2 select-none disabled:cursor-default"
    >
      <span className="flex size-3 shrink-0 items-center justify-center text-ink-3">
        {use.kind === "chat" ? (
          <MessageSquare width={12} height={12} strokeWidth={2} />
        ) : (
          <StatusDot tone="idle" />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate" title={use.title}>
        {use.title}
      </span>
      <span className="shrink-0 text-xs text-ink-4 tabular-nums">{use.when}</span>
    </button>
  );
}

export function MemorySheet({
  content,
  loading,
  missing,
  onClose,
  onForget,
  onChange,
}: {
  content: MemorySheetContent | null;
  loading: boolean;
  missing: boolean;
  onClose: () => void;
  onForget: () => void;
  onChange: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  useHotkey("Escape", onClose, { target: ref });

  return (
    <section
      ref={ref}
      role="dialog"
      aria-label={content ? content.title : "Memory"}
      tabIndex={-1}
      className="enter-pop relative flex max-h-[min(100%,720px)] w-[560px] flex-col rounded-sheet bg-surface-raised p-[22px] shadow-modal outline-none"
    >
      <div className="flex h-6 shrink-0 items-center gap-2 text-xs text-ink-3">
        <Brain width={14} height={14} strokeWidth={2} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate" title={content?.source}>
          {content?.source ?? "Memory"}
        </span>
        <IconButton aria-label="Close" size="sm" className="-mr-1.5 size-6" onClick={onClose}>
          <X width={14} height={14} strokeWidth={2} />
        </IconButton>
      </div>

      {loading && !content ? (
        <div className="flex h-28 items-center justify-center text-sm">
          <Shimmer className="text-ink-3">Opening memory…</Shimmer>
        </div>
      ) : missing || !content ? (
        <div className="flex h-28 items-center justify-center text-sm text-ink-4">
          This memory isn’t there anymore.
        </div>
      ) : (
        <>
          <div className="quiet-scroll -mr-3 min-h-0 flex-1 overflow-y-auto pr-3 select-text [cursor:default]">
            <h2 className="m-0 mt-3 text-xl leading-7 font-semibold text-ink">{content.title}</h2>
            {content.meta && (
              <div className="mt-2 truncate text-xs leading-4 text-ink-4 tabular-nums">
                {content.meta}
              </div>
            )}
            {content.body && (
              <div className="mt-4 flex flex-col gap-3 text-base leading-[22px] text-ink-2">
                <MarkdownText text={content.body} />
              </div>
            )}
            {content.usedIn.length > 0 && (
              <>
                <div className="mt-5 mb-3 h-px bg-line" />
                <div className="mb-1 flex h-5 items-center text-xs text-ink-4">Used in</div>
                <GlideMenu className="flex flex-col gap-px">
                  {content.usedIn.map((use) => (
                    <UsedInRow key={use.id} use={use} />
                  ))}
                </GlideMenu>
              </>
            )}
          </div>
          <div className="mt-5 flex shrink-0 items-center justify-end gap-2">
            {confirming ? (
              <Button variant="destructive" size="md" onClick={onForget}>
                <Trash2 width={14} height={14} strokeWidth={2} />
                Forget it for good
              </Button>
            ) : (
              <Button variant="quiet" size="md" onClick={() => setConfirming(true)}>
                <Trash2 width={14} height={14} strokeWidth={2} />
                Forget
              </Button>
            )}
            <Button size="md" onClick={onChange}>
              <MessageSquare width={14} height={14} strokeWidth={2} />
              Change in a chat
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
