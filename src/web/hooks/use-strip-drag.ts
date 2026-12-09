import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type RefObject,
} from "react";
import { dropIndex, moveItem } from "@/lib/agent-strip";

const DRAG_START_PX = 5;
const EDGE_PX = 80;
const EDGE_SCROLL_PX = 14;
const SETTLE = "translate 200ms var(--ease-out-strong)";
const NOT_A_HANDLE = "button, input, textarea, a, [contenteditable], [role='switch']";

type Drag = { from: number; to: number; dx: number; width: number };

export interface DragTargets {
  item: string;
  handle: string;
  ignore: string;
}

const CARDS: DragTargets = {
  item: "data-strip-id",
  handle: "[data-drag-handle]",
  ignore: NOT_A_HANDLE,
};

function swallowNextClick() {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
}

export function useStripDrag(
  scrollerRef: RefObject<HTMLDivElement | null>,
  ids: readonly string[],
  onReorder?: (ids: string[]) => void,
  targets: DragTargets = CARDS,
) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const before = useRef<Map<string, number> | null>(null);
  const cardsOf = (scroller: HTMLElement) => [
    ...scroller.querySelectorAll<HTMLElement>(`[${targets.item}]`),
  ];
  const idOf = (card: HTMLElement) => card.getAttribute(targets.item) ?? "";

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const lefts = before.current;
    if (!scroller || !lefts || drag) return;
    before.current = null;
    for (const card of cardsOf(scroller)) {
      const offset = (lefts.get(idOf(card)) ?? 0) - card.getBoundingClientRect().left;
      if (!offset) continue;
      card.style.transition = "none";
      card.style.translate = `${offset}px 0`;
      void card.offsetWidth;
      card.style.transition = SETTLE;
      card.style.translate = "";
      card.addEventListener("transitionend", () => (card.style.transition = ""), { once: true });
    }
  });

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const scroller = scrollerRef.current;
    if (!onReorder || event.button !== 0 || !scroller || ids.length < 2) return;
    if (!target.closest(targets.handle) || target.closest(targets.ignore)) return;
    const grabbed = target.closest<HTMLElement>(`[${targets.item}]`);
    const id = grabbed ? idOf(grabbed) : undefined;
    const cards = ids.map((item) =>
      scroller.querySelector<HTMLElement>(`[${targets.item}="${CSS.escape(item)}"]`),
    );
    const from = id ? ids.indexOf(id) : -1;
    if (from < 0 || cards.some((card) => !card)) return;
    const row = cards[0]!.parentElement ?? scroller;
    const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
    const state = {
      from,
      to: from,
      startX: event.clientX,
      pointerX: event.clientX,
      startScroll: scroller.scrollLeft,
      slots: cards.map((card) => ({ left: card!.offsetLeft, width: card!.offsetWidth })),
      width: cards[from]!.offsetWidth + gap,
      moved: false,
      frame: 0,
    };

    const update = () => {
      const dx = state.pointerX - state.startX + scroller.scrollLeft - state.startScroll;
      state.to = dropIndex(state.slots, from, dx);
      setDrag({ from, to: state.to, dx, width: state.width });
    };
    const edgeScroll = () => {
      const rect = scroller.getBoundingClientRect();
      const edge =
        state.pointerX < rect.left + EDGE_PX ? -1 : state.pointerX > rect.right - EDGE_PX ? 1 : 0;
      if (edge) {
        scroller.scrollLeft += edge * EDGE_SCROLL_PX;
        update();
      }
      state.frame = requestAnimationFrame(edgeScroll);
    };
    const move = (moveEvent: globalThis.PointerEvent) => {
      state.pointerX = moveEvent.clientX;
      if (!state.moved) {
        if (Math.abs(moveEvent.clientX - state.startX) < DRAG_START_PX) return;
        state.moved = true;
        document.body.dataset.dragging = "";
        state.frame = requestAnimationFrame(edgeScroll);
      }
      update();
    };
    const finish = (commit: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
      if (!state.moved) return;
      cancelAnimationFrame(state.frame);
      delete document.body.dataset.dragging;
      swallowNextClick();
      before.current = new Map(
        cardsOf(scroller).map((card) => [idOf(card), card.getBoundingClientRect().left]),
      );
      setDrag(null);
      if (commit && state.to !== from) onReorder(moveItem(ids, from, state.to));
    };
    const drop = () => finish(true);
    const cancel = () => finish(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
  };

  const itemStyle = (index: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (index === drag.from) {
      return {
        translate: `${drag.dx}px 0`,
        scale: "1.01",
        transition: "scale 150ms var(--ease-out-strong)",
        zIndex: 10,
        position: "relative",
      };
    }
    const shift =
      drag.from < index && index <= drag.to
        ? -drag.width
        : drag.to <= index && index < drag.from
          ? drag.width
          : 0;
    return { translate: shift ? `${shift}px 0` : undefined, transition: SETTLE };
  };

  return { dragging: drag !== null, onPointerDown, itemStyle };
}
