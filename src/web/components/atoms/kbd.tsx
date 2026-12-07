import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const NUDGED_GLYPHS: Record<string, string> = { "↵": "top-px", "@": "-top-px" };
const NUDGED = /([↵@])/;

export function KeyText({ children }: { children: ReactNode }) {
  if (typeof children !== "string" || !NUDGED.test(children)) return children;
  return children.split(NUDGED).map((part, index) =>
    NUDGED_GLYPHS[part] ? (
      <span key={index} className={cn("relative", NUDGED_GLYPHS[part])}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "rounded-[5px] bg-elevated px-[5px] py-0.5 font-sans text-3xs leading-3 text-ink-3 shadow-[inset_0_0_0_1px_var(--line-strong)]",
        className,
      )}
    >
      <KeyText>{children}</KeyText>
    </kbd>
  );
}

const CAP_SIZE = {
  sm: "h-[22px] min-w-[22px] rounded-chip px-1.5 text-2xs text-ink-2",
  lg: "h-9 min-w-[30px] rounded-control px-2 text-lg text-ink tabular-nums",
} as const;

export function KeyCaps({
  keys,
  size = "sm",
  fill = false,
  className,
}: {
  keys: string[];
  size?: keyof typeof CAP_SIZE;
  fill?: boolean;
  className?: string;
}) {
  return (
    <span className={cn(fill ? "flex" : "inline-flex", "items-center gap-1", className)}>
      {keys.map((key, index) => (
        <kbd
          key={`${index}-${key}`}
          className={cn(
            "inline-flex items-center justify-center bg-elevated font-sans font-medium shadow-[inset_0_0_0_1px_var(--line-strong)]",
            CAP_SIZE[size],
            fill && "flex-1",
          )}
        >
          <KeyText>{key}</KeyText>
        </kbd>
      ))}
    </span>
  );
}
