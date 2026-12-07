import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { Overlay } from "@/components/primitives/overlay";
import { cn } from "@/lib/utils";

export function BottomSheet({
  open,
  onOpenChange,
  title,
  panelRef,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: ReactNode;
  panelRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
  className?: string;
}) {
  const ownRef = useRef<HTMLDivElement>(null);
  const ref = panelRef ?? ownRef;
  useHotkey("Escape", () => onOpenChange(false), { target: ref, enabled: open });
  useEffect(() => {
    if (open) ref.current?.focus({ preventScroll: true });
  }, [open, ref]);
  if (!open) return null;
  return (
    <Overlay fullWindow placement="bottom" onClose={() => onOpenChange(false)}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        // Portaled content still bubbles through React; a tap here must not reach the composer below.
        onMouseDown={(event) => event.stopPropagation()}
        className={cn(
          "enter-sheet relative flex max-h-[calc(100dvh-var(--safe-top,0px)-24px)] w-full max-w-[560px] flex-col rounded-t-sheet bg-elevated pb-[max(16px,calc(var(--safe-bottom,0px)+8px),var(--keyboard-inset,0px))] shadow-modal outline-none",
          "[&_[role=menu]]:w-full! [&_[role=menu]]:animate-none [&_[role=menu]]:bg-transparent [&_[role=menu]]:p-0 [&_[role=menu]]:shadow-none [&_[role=menuitem]]:h-11 [&_[role=menuitem]]:text-md",
          className,
        )}
      >
        <span
          aria-hidden
          className="mx-auto mt-2 mb-1 h-[5px] w-9 shrink-0 rounded-full bg-line-strong"
        />
        {title && (
          <div className="flex min-h-10 shrink-0 items-center px-5 text-md font-semibold text-ink">
            {title}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-1">
          {children}
        </div>
      </div>
    </Overlay>
  );
}
