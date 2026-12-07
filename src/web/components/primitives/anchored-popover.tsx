import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useDismiss } from "@/hooks/use-dismiss";
import { cn } from "@/lib/utils";

type Layer = RefObject<HTMLElement | null>;
type RegisterLayer = (layer: Layer) => () => void;

// A popover opened from inside another is portaled apart from it, so it registers its layer
// with every outer popover; a click or Esc in it then doesn't dismiss them.
const ParentLayer = createContext<RegisterLayer | null>(null);

function useNestedLayers(open: boolean, layer: Layer) {
  const registerWithParent = useContext(ParentLayer);
  const [nested] = useState(() => new Set<Layer>());
  const [register] = useState<RegisterLayer>(() => (child) => {
    nested.add(child);
    const unregister = registerWithParent?.(child);
    return () => {
      nested.delete(child);
      unregister?.();
    };
  });
  useEffect(
    () => (open ? registerWithParent?.(layer) : undefined),
    [open, layer, registerWithParent],
  );
  return { nested, register };
}

const ALIGN = { start: "left-0", end: "right-0" } as const;
const GAP_PX = 8;
const EDGE_PX = 8;

function placeFixed(
  node: HTMLDivElement | null,
  anchor: HTMLDivElement | null,
  align: "start" | "end",
  side: "top" | "bottom" | "right",
) {
  if (!node || !anchor) return;
  const rect = anchor.getBoundingClientRect();
  if (side === "right") {
    node.style.left = `${rect.right + GAP_PX + 4}px`;
    node.style.bottom = `${Math.max(EDGE_PX, window.innerHeight - rect.bottom)}px`;
    return;
  }
  const height = node.offsetHeight;
  const roomAbove = rect.top - GAP_PX - EDGE_PX;
  const roomBelow = window.innerHeight - rect.bottom - GAP_PX - EDGE_PX;
  const fitsAbove = height <= roomAbove;
  const fitsBelow = height <= roomBelow;
  const roomier = roomAbove > roomBelow;
  const above =
    side === "top" ? fitsAbove || (!fitsBelow && roomier) : !fitsBelow && (fitsAbove || roomier);
  node.style.setProperty("--popover-room", `${above ? roomAbove : roomBelow}px`);
  node.style.top = above ? "" : `${rect.bottom + GAP_PX}px`;
  node.style.bottom = above ? `${window.innerHeight - rect.top + GAP_PX}px` : "";
  if (align === "end") node.style.right = `${window.innerWidth - rect.right}px`;
  else node.style.left = `${rect.left}px`;
}

export function AnchoredPopover({
  open,
  onOpenChange,
  trigger,
  children,
  align = "start",
  side = "top",
  strategy = "absolute",
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
  align?: keyof typeof ALIGN;
  side?: "top" | "bottom" | "right";
  strategy?: "absolute" | "fixed";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const { nested, register } = useNestedLayers(open, layerRef);
  useDismiss(ref, open, () => onOpenChange(false), layerRef, nested);
  return (
    <div ref={ref} className={cn("relative flex", className)}>
      {trigger}
      {open &&
        (strategy === "fixed" ? (
          createPortal(
            <div
              ref={(node) => {
                layerRef.current = node;
                placeFixed(node, ref.current, align, side);
              }}
              className="fixed z-50"
            >
              <ParentLayer.Provider value={register}>{children}</ParentLayer.Provider>
            </div>,
            document.body,
          )
        ) : (
          <div
            className={cn(
              "absolute z-30",
              side === "top" && cn("bottom-full mb-2", ALIGN[align]),
              side === "bottom" && cn("top-full mt-2", ALIGN[align]),
              side === "right" && "bottom-0 left-full ml-3",
            )}
          >
            <ParentLayer.Provider value={register}>{children}</ParentLayer.Provider>
          </div>
        ))}
    </div>
  );
}
