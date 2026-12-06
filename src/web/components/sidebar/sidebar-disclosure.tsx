import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Expand } from "@/components/atoms/expand";
import { cn } from "@/lib/utils";

export function SidebarDisclosure({
  label,
  open,
  onToggle,
  className,
  children,
}: {
  label: ReactNode;
  open: boolean;
  onToggle: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <>
      <button
        type="button"
        data-menu-row
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          "interactive press-wide relative flex h-7 w-full cursor-pointer items-center gap-2 rounded-control pr-2 pl-2 text-xs text-ink-4 select-none hover:text-ink-3",
          className,
        )}
      >
        <span className="truncate tabular-nums">{label}</span>
        <ChevronDown
          width={11}
          height={11}
          strokeWidth={2.25}
          className={cn(
            "ml-auto shrink-0 transition-[rotate] duration-200 ease-out-strong",
            !open && "-rotate-90",
          )}
        />
      </button>
      <Expand open={open}>{children}</Expand>
    </>
  );
}
