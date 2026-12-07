import type { CSSProperties } from "react";
import { SIDEBAR_WIDTH, TITLEBAR_HEIGHT } from "@/lib/app-chrome";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings.store";

function useChromeEdges(): CSSProperties {
  const collapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const sidebar = collapsed ? SIDEBAR_WIDTH.rail : SIDEBAR_WIDTH.open;
  return { "--titlebar": `${TITLEBAR_HEIGHT}px`, "--sidebar": `${sidebar}px` } as CSSProperties;
}

export function ChromeEdge() {
  const edges = useChromeEdges();
  return (
    <div
      aria-hidden
      className="chrome-edge pointer-events-none absolute inset-0 -z-10"
      style={edges}
    />
  );
}

export function ChromeGlass({ solid = false }: { solid?: boolean }) {
  const edges = useChromeEdges();
  return (
    <>
      <div
        aria-hidden
        className={cn(
          "chrome-glass pointer-events-none absolute inset-0 backdrop-blur-[40px] backdrop-saturate-[1.2]",
          solid ? "bg-surface" : "bg-page-glass",
        )}
        data-solid={solid || undefined}
        style={edges}
      />
      <div
        aria-hidden
        className={cn(
          "chrome-corner pointer-events-none absolute backdrop-blur-[40px] backdrop-saturate-[1.2]",
          solid ? "bg-surface" : "bg-page-glass",
        )}
        data-solid={solid || undefined}
        style={edges}
      />
    </>
  );
}
