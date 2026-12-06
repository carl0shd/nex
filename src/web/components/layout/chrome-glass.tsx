import type { CSSProperties } from "react";
import { SIDEBAR_WIDTH, TITLEBAR_HEIGHT } from "@/lib/app-chrome";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings.store";

export function ChromeGlass({ solid = false }: { solid?: boolean }) {
  const collapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const sidebar = collapsed ? SIDEBAR_WIDTH.rail : SIDEBAR_WIDTH.open;
  return (
    <div
      aria-hidden
      className={cn(
        "chrome-glass pointer-events-none absolute inset-0 backdrop-blur-[40px] backdrop-saturate-[1.2]",
        solid ? "bg-surface" : "bg-page-glass",
      )}
      style={{ "--titlebar": `${TITLEBAR_HEIGHT}px`, "--sidebar": `${sidebar}px` } as CSSProperties}
    />
  );
}
