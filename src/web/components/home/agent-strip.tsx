import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useStripDrag } from "@/hooks/use-strip-drag";
import { STRIP_CARD_MAX, STRIP_PEEK_PX } from "@/lib/agent-strip";
import { cn } from "@/lib/utils";
import { useAttentionStore } from "@/stores/attention.store";

export interface StripItem {
  id: string;
  name: string;
  waiting?: boolean;
  card: ReactNode;
}

export interface StripTabs {
  header: ReactNode;
  activeId: string;
  bar: ReactNode;
}

export function StripSummary({
  working,
  waiting,
  idle,
}: {
  working: number;
  waiting: number;
  idle: number;
}) {
  return (
    <span className="text-xs whitespace-nowrap text-ink-3 tabular-nums">
      <span className="text-green">{working} working</span>
      {waiting > 0 && (
        <>
          {" · "}
          <span className="text-orange">{waiting} needs you</span>
        </>
      )}
      {idle > 0 && ` · ${idle} idle`}
    </span>
  );
}

export function GlassPill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "flex h-7 min-w-0 items-center gap-2.5 rounded-full bg-surface-glass px-3 shadow-hairline backdrop-blur-[28px] backdrop-saturate-[1.2]",
        className,
      )}
    >
      {children}
    </div>
  );
}

type MapEntry = Pick<StripItem, "id" | "name" | "waiting">;

function ScrollMap({
  items,
  visible,
  onJump,
}: {
  items: readonly MapEntry[];
  visible: ReadonlySet<string>;
  onJump: (id: string) => void;
}) {
  return (
    <nav
      aria-label="Scroll position"
      className="absolute bottom-1 left-1/2 flex h-5 w-[360px] -translate-x-1/2 gap-[3px]"
    >
      {items.map((item) => {
        const shown = visible.has(item.id);
        return (
          <button
            key={item.id}
            type="button"
            title={item.name}
            aria-label={`Show ${item.name}`}
            onClick={() => onJump(item.id)}
            className="group/segment flex flex-1 cursor-pointer items-center"
          >
            <span
              className={cn(
                "interactive h-1 w-full rounded-full",
                item.waiting
                  ? shown
                    ? "bg-orange/75"
                    : "bg-orange/40 group-hover/segment:bg-orange/60"
                  : shown
                    ? "bg-ink/35"
                    : "bg-ink/10 group-hover/segment:bg-ink/20",
              )}
            />
          </button>
        );
      })}
    </nav>
  );
}

function useVisible(rootRef: RefObject<HTMLElement | null>, attribute: string, idsKey: string) {
  const [visible, setVisible] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) =>
        setVisible((previous) => {
          const next = new Set(previous);
          for (const entry of entries) {
            const id = entry.target.getAttribute(attribute) ?? "";
            if (entry.isIntersecting) next.add(id);
            else next.delete(id);
          }
          return next;
        }),
      { root, threshold: 0.6 },
    );
    root.querySelectorAll(`[${attribute}]`).forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [rootRef, attribute, idsKey]);
  return visible;
}

function usePublishOnScreen(rootRef: RefObject<HTMLElement | null>, idsKey: string) {
  const setVisibleIds = useAttentionStore((s) => s.setVisibleIds);
  const onScreenRef = useRef(new Set<string>());

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onScreen = onScreenRef.current;
    const cards = [...root.querySelectorAll("[data-strip-id]")];
    const ids = new Set(cards.map((card) => card.getAttribute("data-strip-id") ?? ""));
    for (const id of onScreen) if (!ids.has(id)) onScreen.delete(id);
    setVisibleIds([...onScreen]);
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = entry.target.getAttribute("data-strip-id") ?? "";
        if (entry.isIntersecting) onScreen.add(id);
        else onScreen.delete(id);
      }
      setVisibleIds([...onScreen]);
    });
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [rootRef, idsKey, setVisibleIds]);

  useEffect(() => () => setVisibleIds([]), [setVisibleIds]);
}

const idsOf = (items: readonly { id: string }[]) => items.map((item) => item.id).join("\n");

const scrollMemory = new Map<string, number>();

function useScrollMemory(
  ref: RefObject<HTMLElement | null>,
  key: string,
  axis: "scrollLeft" | "scrollTop",
) {
  useLayoutEffect(() => {
    const scroller = ref.current;
    if (!scroller) return;
    const saved = scrollMemory.get(key);
    if (saved !== undefined) scroller[axis] = saved;
    const remember = () => scrollMemory.set(key, scroller[axis]);
    scroller.addEventListener("scroll", remember, { passive: true });
    return () => scroller.removeEventListener("scroll", remember);
  }, [ref, key, axis]);
}

function useInitialJump(
  initialId: string | undefined,
  jump: (id: string, behavior: ScrollBehavior) => void,
) {
  const jumpRef = useRef(jump);
  const jumpedRef = useRef(false);
  useEffect(() => {
    jumpRef.current = jump;
  });
  useEffect(() => {
    if (!initialId) return;
    jumpRef.current(initialId, jumpedRef.current ? "smooth" : "instant");
    jumpedRef.current = true;
  }, [initialId]);
}

function StripRow({
  scrollKey,
  items,
  initialId,
  trailing,
  onSelect,
  onReorder,
}: {
  scrollKey: string;
  items: readonly StripItem[];
  initialId?: string;
  trailing?: ReactNode;
  onSelect?: (id: string) => void;
  onReorder?: (ids: string[]) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const visible = useVisible(scrollerRef, "data-strip-id", idsOf(items));
  useScrollMemory(scrollerRef, scrollKey, "scrollLeft");
  const { onPointerDown, itemStyle } = useStripDrag(
    scrollerRef,
    items.map((item) => item.id),
    onReorder,
  );

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const observer = new ResizeObserver(() =>
      scroller.style.setProperty(STRIP_CARD_MAX, `${scroller.clientWidth - STRIP_PEEK_PX * 2}px`),
    );
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const jump = (id: string, behavior: ScrollBehavior = "smooth") => {
    const scroller = scrollerRef.current;
    const card = scroller?.querySelector<HTMLElement>(`[data-strip-id="${id}"]`);
    if (!scroller || !card) return;
    const left = card.offsetLeft - scroller.offsetLeft;
    const shown =
      left >= scroller.scrollLeft &&
      left + card.offsetWidth <= scroller.scrollLeft + scroller.clientWidth;
    if (!shown) scroller.scrollTo({ left: left - STRIP_PEEK_PX, behavior });
  };
  useInitialJump(initialId, jump);

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        ref={scrollerRef}
        onPointerDown={onPointerDown}
        className="flex min-h-0 flex-1 scroll-px-[62px] gap-2.5 overflow-x-auto overflow-y-hidden pr-[62px] pl-3 pt-1 pb-8 no-scrollbar"
      >
        {items.map((item, index) => (
          <div
            key={item.id}
            data-strip-id={item.id}
            style={itemStyle(index)}
            className="flex h-full shrink-0"
          >
            {item.card}
          </div>
        ))}
        {trailing && <div className="flex h-full shrink-0">{trailing}</div>}
      </div>
      <ScrollMap
        items={items}
        visible={visible}
        onJump={(id) => {
          jump(id);
          onSelect?.(id);
        }}
      />
    </div>
  );
}

function TabbedTasks({ items, tabs }: { items: readonly StripItem[]; tabs: StripTabs }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col px-3 pt-1 pb-3">
      <div className="relative min-h-0 flex-1">
        {items.map((item) => {
          const active = item.id === tabs.activeId;
          return (
            <div
              key={item.id}
              data-strip-id={active ? item.id : undefined}
              inert={!active}
              className={cn("absolute inset-0 flex", !active && "invisible")}
            >
              {item.card}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AgentStrip({
  items,
  tabs,
  summary,
  initialId,
  trailing,
  onSelect,
  onReorder,
}: {
  items: readonly StripItem[];
  tabs?: StripTabs;
  summary: ReactNode;
  initialId?: string;
  trailing?: ReactNode;
  onSelect?: (id: string) => void;
  onReorder?: (ids: string[]) => void;
}) {
  const stripRef = useRef<HTMLDivElement>(null);
  usePublishOnScreen(stripRef, tabs ? `${tabs.activeId}\n\n${idsOf(items)}` : idsOf(items));
  return (
    <div ref={stripRef} className="relative flex min-w-0 flex-1 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 px-3">
        <GlassPill>{summary}</GlassPill>
        {tabs?.header}
        {tabs && <div className="flex min-w-0 flex-1 items-center gap-1.5">{tabs.bar}</div>}
      </div>
      {tabs ? (
        <TabbedTasks items={items} tabs={tabs} />
      ) : (
        <StripRow
          scrollKey="strip"
          items={items}
          initialId={initialId}
          trailing={trailing}
          onSelect={onSelect}
          onReorder={onReorder}
        />
      )}
    </div>
  );
}
