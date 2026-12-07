import type { RefObject } from "react";
import { createPortal } from "react-dom";
import { DitherScene } from "@/components/atoms/dither-scene";
import { useAppBackdrop } from "@/components/layout/app-backdrop";
import { ChromeGlass } from "@/components/layout/chrome-glass";
import { TASKS_SCENE_QUIET, type ScenePhase } from "@/lib/dither-scene";
import { cn } from "@/lib/utils";
import { useAttentionStore } from "@/stores/attention.store";

export function HomeBackdrop({
  phase,
  focusRef,
  fullWindow = false,
  quiet = false,
  solidChrome = false,
}: {
  phase: ScenePhase;
  focusRef?: RefObject<HTMLElement | null>;
  fullWindow?: boolean;
  quiet?: boolean;
  solidChrome?: boolean;
}) {
  const backdrop = useAppBackdrop();
  const windowVisible = useAttentionStore((s) => s.windowVisible);
  const treatment = quiet ? TASKS_SCENE_QUIET[phase] : "none";
  const scene = (
    <>
      <DitherScene
        phase={phase}
        focusRef={focusRef}
        paused={solidChrome || !windowVisible}
        className={cn("scene-dim", treatment === "dim" && "scene-dim-on")}
      />
      <div
        aria-hidden
        className="scene-veil"
        data-on={treatment === "veil" || undefined}
        style={{ background: `var(--scene-${phase}-0)` }}
      />
    </>
  );
  if (!fullWindow || !backdrop) return scene;
  return createPortal(
    <>
      {scene}
      <ChromeGlass solid={solidChrome} />
    </>,
    backdrop,
  );
}
