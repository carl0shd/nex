import { useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { ResizeHandle } from "@/components/primitives/resize-handle";
import { cn } from "@/lib/utils";

const DOCK_MIN = 600;
const DOCK_DEFAULT = 600;
const CHAT_MIN = 360;

export function ExpandedTaskView({
  ref,
  label,
  header,
  strip,
  banner,
  chat,
  dock,
  dockOpen,
  dockExpanded,
  dockWidth,
  onDockWidthChange,
  className,
  style,
}: {
  ref?: Ref<HTMLElement>;
  label: string;
  header: ReactNode;
  strip?: ReactNode;
  banner?: ReactNode;
  chat: ReactNode;
  dock: ReactNode;
  dockOpen: boolean;
  dockExpanded: boolean;
  dockWidth: number;
  onDockWidthChange: (width: number) => void;
  className?: string;
  style?: CSSProperties;
}) {
  const full = dockOpen && dockExpanded;
  const bodyRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const [animating, setAnimating] = useState(false);
  const [shownFull, setShownFull] = useState(full);
  if (shownFull !== full) {
    setShownFull(full);
    setAnimating(true);
  }
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      style={style}
      className={cn(
        "relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-tl-[12px] bg-surface outline-none",
        className,
      )}
    >
      {header}
      {strip}
      {banner}
      <div
        ref={bodyRef}
        style={{ "--dock-w": `${Math.max(DOCK_MIN, dockWidth)}px` } as CSSProperties}
        className="relative flex min-h-0 flex-1 overflow-hidden"
      >
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col transition-[opacity,visibility] duration-150 ease-out",
            dockOpen && "mr-(--dock-w)",
            full && "invisible opacity-0",
          )}
        >
          {chat}
        </div>
        <div
          ref={dockRef}
          style={{ width: full ? "100%" : "var(--dock-w)" }}
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget && event.propertyName === "width")
              setAnimating(false);
          }}
          className={cn(
            "absolute inset-y-0 right-0 flex min-h-0 min-w-0 flex-col border-l border-line-soft bg-surface",
            animating && "transition-[width] duration-[250ms] ease-out-strong",
            !dockOpen && "pointer-events-none invisible",
          )}
        >
          {dockOpen && !full && (
            <ResizeHandle
              edge="left"
              width={Math.max(DOCK_MIN, dockWidth)}
              min={DOCK_MIN}
              reset={DOCK_DEFAULT}
              measure={() => ({
                width: dockRef.current?.offsetWidth ?? dockWidth,
                max: (bodyRef.current?.clientWidth ?? dockWidth) - CHAT_MIN,
              })}
              onResize={(width) => bodyRef.current?.style.setProperty("--dock-w", `${width}px`)}
              onCommit={onDockWidthChange}
              className="absolute inset-y-0 -left-1.5 z-10 w-3"
            />
          )}
          {dock}
        </div>
      </div>
    </section>
  );
}

export function TaskChat({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col pt-1 [--chat-width:620px]">{children}</div>;
}
