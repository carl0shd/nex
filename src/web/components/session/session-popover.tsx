import type { ComponentType, ReactNode } from "react";
import { Spinner } from "@/components/atoms/spinner";
import GlideMenu from "@/components/primitives/glide-menu";
import { cn } from "@/lib/utils";

type RowIcon = ComponentType<{ width?: number; height?: number; strokeWidth?: number }>;

const POPOVER_HIGHLIGHT = "-inset-x-1.5 rounded-control bg-hover";

export function SessionPopover({
  title,
  meta,
  footer,
  children,
}: {
  title: string;
  meta?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-label={title}
      className="enter-pop flex max-h-(--popover-room,100vh) w-[300px] flex-col rounded-menu bg-elevated py-2.5 shadow-overlay"
    >
      <div className="flex h-[22px] shrink-0 items-center px-3 text-xs font-medium text-ink-3">
        {title}
        {meta && <span className="ml-auto font-normal text-ink-4">{meta}</span>}
      </div>
      <div className="quiet-scroll min-h-0 overflow-y-auto px-3">
        <GlideMenu highlightClassName={POPOVER_HIGHLIGHT}>{children}</GlideMenu>
      </div>
      {footer && (
        <div className="shrink-0 px-3">
          <PopoverSeparator />
          <GlideMenu highlightClassName={POPOVER_HIGHLIGHT}>{footer}</GlideMenu>
        </div>
      )}
    </div>
  );
}

export function PopoverRow({
  leading,
  label,
  trailing,
  mono = false,
}: {
  leading: ReactNode;
  label: ReactNode;
  trailing?: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex h-[30px] min-w-0 items-center gap-2.5">
      <span className="flex w-5 shrink-0 justify-center text-ink-4">{leading}</span>
      <span className={mono ? "truncate font-mono text-xs text-ink" : "truncate text-sm text-ink"}>
        {label}
      </span>
      {trailing && <span className="ml-auto flex shrink-0 items-center gap-1.5">{trailing}</span>}
    </div>
  );
}

export function PopoverAction({
  icon: Icon,
  label,
  meta,
  onClick,
}: {
  icon: RowIcon;
  label: string;
  meta?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      data-menu-row
      onClick={onClick}
      className="interactive press-wide relative flex h-[30px] w-full cursor-pointer items-center gap-2.5 text-left text-sm text-ink select-none"
    >
      <span className="flex w-5 justify-center text-ink-3">
        <Icon width={13} height={13} strokeWidth={2} />
      </span>
      {label}
      {meta && <span className="ml-auto text-2xs text-ink-4">{meta}</span>}
    </button>
  );
}

export function PopoverRowButton({
  tone,
  busy = false,
  onClick,
  children,
}: {
  tone: "orange" | "neutral";
  busy?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={cn(
        "interactive press relative flex h-6 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs select-none hover:bg-hover-2 disabled:pointer-events-none disabled:opacity-60",
        tone === "orange" ? "text-orange" : "text-ink-3",
      )}
    >
      {busy && <Spinner className="size-2.5" />}
      {children}
    </button>
  );
}

export function PopoverSeparator() {
  return <div className="my-1.5 h-px bg-line" />;
}
