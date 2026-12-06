import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

const DOUBLE_PRESS_MS = 400;

export function ResizeHandle({
  width,
  min,
  reset: resetTo = min,
  edge = "right",
  measure,
  onResize,
  onCommit,
  className,
}: {
  width: number;
  min: number;
  reset?: number;
  edge?: "left" | "right";
  measure: () => { width: number; max: number };
  onResize: (width: number) => void;
  onCommit: (width: number) => void;
  className?: string;
}) {
  const drag = useRef<{ x: number; width: number; max: number; current: number } | null>(null);
  const lastPress = useRef(0);
  const reset = () => {
    onResize(resetTo);
    onCommit(resetTo);
  };
  const [dragging, setDragging] = useState(false);
  const clamp = (value: number, upper: number) =>
    Math.round(Math.min(Math.max(value, min), Math.max(min, upper)));

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize"
      aria-valuenow={width}
      aria-valuemin={min}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        const now = event.timeStamp;
        const twice = now - lastPress.current < DOUBLE_PRESS_MS;
        lastPress.current = twice ? 0 : now;
        if (twice) {
          reset();
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        const start = measure();
        drag.current = { x: event.clientX, ...start, current: start.width };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start) return;
        const moved = (event.clientX - start.x) * (edge === "left" ? -1 : 1);
        start.current = clamp(start.width + moved, start.max);
        onResize(start.current);
      }}
      onPointerUp={() => {
        const end = drag.current;
        if (!end) return;
        drag.current = null;
        setDragging(false);
        if (end.current !== end.width) onCommit(end.current);
      }}
      onLostPointerCapture={() => {
        const end = drag.current;
        if (!end) return;
        drag.current = null;
        setDragging(false);
        if (end.current !== end.width) onCommit(end.current);
      }}
      className={cn("group/resize flex cursor-col-resize justify-center select-none", className)}
    >
      <span
        className={cn(
          "w-0.5 rounded-full bg-line-focus transition-opacity duration-150 ease-out",
          dragging ? "opacity-100" : "opacity-0 group-hover/resize:opacity-100",
        )}
      />
    </div>
  );
}
