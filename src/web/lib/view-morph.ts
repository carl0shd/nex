const EASE_SURFACE = "cubic-bezier(0.32, 0.72, 0, 1)";
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const CARD_RADIUS = 22;
const VIEW_RADIUS = 0;
const GROW_MS = 300;
const SHRINK_MS = 300;
const CONTENT_OUT_MS = 90;
const CONTENT_IN_MS = 180;

let origin: { sessionId: string; rect: DOMRect } | null = null;

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function clipTo(view: Element, card: DOMRect, radius: number) {
  const box = view.getBoundingClientRect();
  const inset = [
    card.top - box.top,
    box.right - card.right,
    box.bottom - card.bottom,
    card.left - box.left,
  ].map((value) => `${Math.max(0, value)}px`);
  return `inset(${inset.join(" ")} round ${radius}px)`;
}

const fullClip = `inset(0px 0px 0px 0px round ${VIEW_RADIUS}px)`;

function fadeContent(surface: Element, direction: "in" | "out", delay = 0) {
  const frames =
    direction === "in"
      ? [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ]
      : [{ opacity: 1 }, { opacity: 0 }];
  const options: KeyframeAnimationOptions = {
    duration: direction === "in" ? CONTENT_IN_MS : CONTENT_OUT_MS,
    delay,
    easing: EASE_OUT,
    fill: direction === "in" ? "backwards" : "forwards",
  };
  return [...surface.children].map((child) => child.animate(frames, options));
}

export function rememberCard(sessionId: string, card: Element | null) {
  origin = card ? { sessionId, rect: card.getBoundingClientRect() } : null;
}

export function growFromCard(sessionId: string, view: Element | null) {
  if (!view || origin?.sessionId !== sessionId || reduced()) return;
  view.animate([{ clipPath: clipTo(view, origin.rect, CARD_RADIUS) }, { clipPath: fullClip }], {
    duration: GROW_MS,
    easing: EASE_SURFACE,
  });
  fadeContent(view, "in", GROW_MS * 0.45);
}

function stripCard(sessionId: string) {
  return document.querySelector(`[data-strip-id="${CSS.escape(sessionId)}"] section`);
}

export function shrinkToCard(sessionId: string, view: Element | null, done: () => void) {
  const card = stripCard(sessionId);
  const target =
    card?.getBoundingClientRect() ?? (origin?.sessionId === sessionId ? origin.rect : null);
  if (!view || !target || reduced()) {
    done();
    return;
  }
  fadeContent(view, "out");
  if (card) fadeContent(card, "in", SHRINK_MS * 0.5);
  const surface = view.animate(
    [
      { clipPath: fullClip, opacity: 1 },
      { opacity: 1, offset: 0.55 },
      { clipPath: clipTo(view, target, CARD_RADIUS), opacity: 0 },
    ],
    { duration: SHRINK_MS, delay: CONTENT_OUT_MS / 2, easing: EASE_SURFACE, fill: "forwards" },
  );
  surface.onfinish = done;
}
