import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function SessionChip({
  open = false,
  popup = true,
  title,
  onClick,
  children,
}: {
  open?: boolean;
  popup?: boolean;
  title?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-haspopup={popup ? "dialog" : undefined}
      aria-expanded={popup ? open : undefined}
      title={title}
      onClick={onClick}
      className={cn(
        "interactive press-wide flex h-7 max-w-[280px] min-w-0 shrink-0 cursor-pointer items-center gap-[7px] rounded-full pl-2.5 text-2xs font-medium whitespace-nowrap text-ink-2 select-none",
        popup ? "pr-2" : "pr-2.5",
        open
          ? "bg-hover-2 shadow-[inset_0_0_0_1px_var(--line-focus)]"
          : "shadow-[inset_0_0_0_1px_var(--line-chip)] hover:bg-hover",
      )}
    >
      {children}
      {popup && <ChevronDown width={10} height={10} strokeWidth={2.5} className="text-ink-4" />}
    </button>
  );
}
