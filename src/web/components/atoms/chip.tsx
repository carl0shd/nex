import { Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/atoms/status-dot";

export type ChipSize = "sm" | "md";

const SIZE: Record<ChipSize, string> = {
  sm: "h-[26px] text-2xs",
  md: "h-7 text-xs",
};

type ChipProps = {
  children: React.ReactNode;
  size?: ChipSize;
  running?: boolean;
  meta?: string;
  onClick?: () => void;
  className?: string;
};

export function Chip({
  children,
  size = "sm",
  running = false,
  meta,
  onClick,
  className,
}: ChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "interactive press inline-flex shrink-0 cursor-pointer items-center rounded-full shadow-[inset_0_0_0_1px_var(--line-chip)] select-none hover:bg-hover",
        SIZE[size],
        size === "md" ? "gap-2 px-3" : "gap-1.5 px-[9px]",
        running ? "text-ink-2" : "text-ink-3",
        className,
      )}
    >
      {running ? (
        <StatusDot tone="green" />
      ) : (
        <Play width={size === "md" ? 10 : 9} height={size === "md" ? 10 : 9} strokeWidth={2.5} />
      )}
      {children}
      {meta && <span className="text-ink-4">{meta}</span>}
    </button>
  );
}

export function CountChip({
  count,
  open,
  size = "sm",
  running = false,
  onClick,
  className,
}: {
  count: number;
  size?: ChipSize;
  open?: boolean;
  running?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={`${count} more`}
      aria-expanded={open}
      onClick={onClick}
      className={cn(
        "interactive press inline-flex shrink-0 cursor-pointer items-center rounded-full tabular-nums text-ink-3 shadow-[inset_0_0_0_1px_var(--line-chip)] select-none hover:bg-hover",
        SIZE[size],
        size === "md" ? "px-2.5" : "px-2",
        open && "bg-hover text-ink-2",
        className,
      )}
    >
      {running && <span className="mr-1.5 size-1.5 rounded-full bg-green" />}+{count}
    </button>
  );
}
