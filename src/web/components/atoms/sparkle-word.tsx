import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SparkleWord({
  tone = "violet",
  children,
}: {
  tone?: "violet" | "ink";
  children: ReactNode;
}) {
  return (
    <span className={cn("sparkle-word", tone === "ink" && "sparkle-word-ink")}>{children}</span>
  );
}
