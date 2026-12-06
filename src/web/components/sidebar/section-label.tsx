import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export function SidebarAction({
  className,
  children,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  "aria-label": string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(
        "interactive press flex size-[22px] shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-4 select-none hover:bg-hover hover:text-ink-2 aria-expanded:bg-hover aria-expanded:text-ink-2",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function SectionLabel({
  label,
  count,
  urgent = false,
  addLabel,
  onAdd,
}: {
  label: string;
  count: number;
  urgent?: boolean;
  addLabel?: string;
  onAdd?: () => void;
}) {
  return (
    <span className="flex h-[26px] items-center gap-1.5 pr-1 pl-2 text-2xs font-medium text-ink-3">
      {label}
      {count > 0 && (
        <span className={cn("font-normal tabular-nums", urgent ? "text-orange" : "text-ink-4")}>
          {count}
        </span>
      )}
      {onAdd && addLabel && (
        <SidebarAction aria-label={addLabel} title={addLabel} onClick={onAdd} className="ml-auto">
          <Plus width={12} height={12} strokeWidth={2.25} />
        </SidebarAction>
      )}
    </span>
  );
}
