import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";

export function ExpandedTaskView({
  ref,
  label,
  header,
  strip,
  banner,
  chat,
  dock,
  dockOpen,
  dockExpanded,
  className,
}: {
  ref?: Ref<HTMLElement>;
  label: string;
  header: ReactNode;
  strip: ReactNode;
  banner?: ReactNode;
  chat: ReactNode;
  dock: ReactNode;
  dockOpen: boolean;
  dockExpanded: boolean;
  className?: string;
}) {
  const full = dockOpen && dockExpanded;
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      className={cn(
        "relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-panel bg-surface shadow-card outline-none",
        className,
      )}
    >
      {header}
      {strip}
      {banner}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className={cn("min-w-0 flex-1 flex-col", full ? "hidden" : "flex")}>{chat}</div>
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-col",
            !dockOpen
              ? "pointer-events-none invisible absolute inset-y-0 right-0 w-[500px]"
              : full
                ? "flex-1"
                : "w-[500px] shrink-0 border-l border-line-soft",
          )}
        >
          {dock}
        </div>
      </div>
    </section>
  );
}

export function TaskChat({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 justify-center px-3 pt-1">
      <div className="flex min-h-0 w-full max-w-[640px] flex-col">{children}</div>
    </div>
  );
}
