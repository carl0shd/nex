import { cn } from "@/lib/utils";

export function FilterChip({
  label,
  count,
  active,
  onClick,
  className,
}: {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "interactive press inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-medium select-none",
        active
          ? "bg-ink text-inverse"
          : "text-ink-2 shadow-[inset_0_0_0_1px_var(--line-chip)] hover:bg-hover",
        className,
      )}
    >
      {label}
      {count !== undefined && (
        <span className={cn("tabular-nums", active ? "opacity-60" : "text-ink-4")}>{count}</span>
      )}
    </button>
  );
}
