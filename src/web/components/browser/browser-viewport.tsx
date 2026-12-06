import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { MousePointer2, Pen, SquareDashed, Type, X } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { cn } from "@/lib/utils";

export type ViewportDevice = "desktop" | "phone";

export type ElementBox = { x: number; y: number; width: number; height: number };

export type AnnotateTool = "pick" | "draw" | "box" | "text";

export function BrowserViewport({
  device = "desktop",
  driving = false,
  children,
  overlay,
}: {
  device?: ViewportDevice;
  driving?: boolean;
  children: ReactNode;
  overlay?: ReactNode;
}) {
  return (
    <div className="relative mx-2 mb-2 min-h-0 flex-1 overflow-hidden rounded-field bg-canvas">
      {device === "phone" ? (
        <div className="flex h-full items-start justify-center overflow-hidden px-4 pt-4">
          <div className="relative h-[calc(100%-16px)] w-[390px] max-w-full overflow-hidden rounded-[22px] shadow-raised">
            {children}
          </div>
        </div>
      ) : (
        <div className="relative h-full overflow-hidden">{children}</div>
      )}
      {overlay}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 rounded-field",
          driving ? "browser-aura" : "shadow-[inset_0_0_0_1px_var(--line)]",
        )}
      />
    </div>
  );
}

export function ElementHighlight({ box, selector }: { box: ElementBox; selector: string }) {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute z-10 rounded-[9px] bg-blue/12 shadow-[0_0_0_2px_var(--blue)] transition-[left,top,width,height] duration-150 ease-out-strong"
        style={{ left: box.x, top: box.y, width: box.width, height: box.height }}
      />
      <div
        className="pointer-events-none absolute z-10 flex h-[26px] items-center gap-2.5 rounded-[7px] bg-surface-raised px-2.5 font-mono text-2xs whitespace-nowrap shadow-[0_6px_16px_-6px_rgb(0_0_0/50%)]"
        style={{ left: box.x, top: box.y - 32 }}
      >
        <span className="text-blue">{selector}</span>
        <span className="text-ink-3">
          {Math.round(box.width)} × {Math.round(box.height)}
        </span>
      </div>
    </>
  );
}

const LABEL_ROOM = { x: 240, y: 56 };

function useEdges(ref: RefObject<HTMLElement | null>, x: number, y: number) {
  const [edges, setEdges] = useState({ right: false, bottom: false });
  useLayoutEffect(() => {
    const box = ref.current?.offsetParent;
    if (!box) return;
    const right = x + LABEL_ROOM.x > box.clientWidth;
    const bottom = y + LABEL_ROOM.y > box.clientHeight;
    setEdges((current) =>
      current.right === right && current.bottom === bottom ? current : { right, bottom },
    );
  }, [ref, x, y]);
  return edges;
}

export function ClaudeCursor({
  x,
  y,
  action,
  clickAt,
  visible = true,
}: {
  x: number;
  y: number;
  action: string;
  clickAt: number;
  visible?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { right, bottom } = useEdges(ref, x, y);
  return (
    <div
      ref={ref}
      aria-hidden
      className={cn(
        "pointer-events-none absolute z-20 transition-[left,top,opacity] duration-[400ms,400ms,200ms] ease-[cubic-bezier(0.77,0,0.175,1)]",
        !visible && "opacity-0",
      )}
      style={{ left: x, top: y }}
    >
      <span
        key={`ring-${clickAt}`}
        className="cursor-click absolute -top-2 -left-2 size-4 rounded-full bg-green/40"
      />
      <svg
        key={`tip-${clickAt}`}
        width={18}
        height={18}
        viewBox="0 0 24 24"
        className="cursor-press absolute -top-px -left-px origin-top-left drop-shadow-[0_1px_2px_rgb(0_0_0/30%)]"
      >
        <path
          d="M5 3.2v16.6c0 .5.6.7.9.4l4.1-4.3 2.9 6.2c.1.3.5.4.8.3l2.1-1c.3-.1.4-.5.3-.8l-2.9-6.1 5.9-.3c.5 0 .7-.6.4-.9L5.9 2.8c-.3-.3-.9-.1-.9.4z"
          className="fill-ink stroke-page"
          strokeWidth={1.4}
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={cn(
          "absolute flex h-[22px] max-w-[220px] items-center bg-accent px-2 text-2xs font-medium whitespace-nowrap text-on-accent shadow-[0_2px_8px_rgb(0_0_0/24%)] transition-[translate,border-radius] duration-200 ease-out-strong",
          right ? "right-1" : "left-3",
          bottom ? "bottom-1" : "top-4",
          right
            ? bottom
              ? "rounded-[9px_9px_3px_9px]"
              : "rounded-[9px_3px_9px_9px]"
            : bottom
              ? "rounded-[9px_9px_9px_3px]"
              : "rounded-[3px_9px_9px_9px]",
        )}
      >
        <span className="truncate">{action}</span>
      </span>
    </div>
  );
}

const TOOLS: { tool: AnnotateTool; label: string; icon: typeof MousePointer2 }[] = [
  { tool: "pick", label: "Pick", icon: MousePointer2 },
  { tool: "draw", label: "Draw", icon: Pen },
  { tool: "box", label: "Box", icon: SquareDashed },
  { tool: "text", label: "Text", icon: Type },
];

export function AnnotateToolbar({
  tool,
  onToolChange,
  onAddToChat,
  onStop,
}: {
  tool: AnnotateTool;
  onToolChange: (tool: AnnotateTool) => void;
  onAddToChat?: () => void;
  onStop?: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Annotate"
      className="enter-toast absolute bottom-3.5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-menu bg-surface-raised p-1 shadow-[0_0_0_1px_var(--line-strong),0_12px_28px_-10px_rgb(0_0_0/60%)]"
    >
      {TOOLS.map(({ tool: value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={tool === value}
          onClick={() => onToolChange(value)}
          className={cn(
            "interactive press flex size-[30px] cursor-pointer items-center justify-center rounded-control select-none",
            tool === value ? "bg-blue/18 text-blue" : "text-ink-2 hover:bg-hover hover:text-ink",
          )}
        >
          <Icon width={14} height={14} strokeWidth={2} />
        </button>
      ))}
      <span aria-hidden className="mx-1 h-[18px] w-px bg-line-strong" />
      <Button
        variant="primary"
        size="sm"
        className="h-[30px] rounded-control"
        onClick={onAddToChat}
      >
        Add to chat
      </Button>
      <button
        type="button"
        aria-label="Stop picking"
        onClick={onStop}
        className="interactive press flex size-[30px] cursor-pointer items-center justify-center rounded-control text-ink-2 select-none hover:bg-hover hover:text-ink"
      >
        <X width={13} height={13} strokeWidth={2} />
      </button>
    </div>
  );
}
