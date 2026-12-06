import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type RowIcon = ComponentType<{ width?: number; height?: number; strokeWidth?: number }>;

export function OnboardingCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-panel bg-surface shadow-card", className)}>
      {children}
    </div>
  );
}

export function IconTile({
  icon: Icon,
  tone = "neutral",
}: {
  icon: RowIcon;
  tone?: "neutral" | "green" | "orange";
}) {
  return (
    <span
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-control",
        tone === "green" && "bg-green-tint text-green",
        tone === "orange" && "bg-orange-tint text-orange",
        tone === "neutral" && "bg-hover text-ink-2",
      )}
    >
      <Icon width={14} height={14} strokeWidth={2} />
    </span>
  );
}

export function InstallRow({
  icon,
  tone,
  title,
  detail,
  trailing,
}: {
  icon: RowIcon;
  tone?: "neutral" | "green" | "orange";
  title: ReactNode;
  detail: string;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-3">
      <IconTile icon={icon} tone={tone} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 text-sm font-medium text-ink">{title}</span>
        <span className="text-xs text-ink-3">{detail}</span>
      </span>
      {trailing}
    </div>
  );
}
