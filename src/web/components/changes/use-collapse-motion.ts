import { useLayoutEffect, useRef, useState, type RefObject } from "react";

const MOTION_MS = 220;

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((item) => b.includes(item));

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const fileHeader = (root: HTMLElement | null, path: string) =>
  root?.querySelector<HTMLElement>(`[data-diff-path="${CSS.escape(path)}"]`) ?? null;

const fileHost = (root: HTMLElement | null, path: string) =>
  fileHeader(root, path)?.closest<HTMLElement>("diffs-container") ?? null;

function visibleHeight(root: HTMLElement | null, host: HTMLElement, height: number) {
  if (!root) return height;
  const below = root.getBoundingClientRect().bottom - host.getBoundingClientRect().top;
  return Math.max(0, Math.min(height, below));
}

function easing() {
  const value = getComputedStyle(document.documentElement).getPropertyValue("--ease-out-strong");
  return value.trim() || "ease-out";
}

// CodeView drops a file's body the moment it collapses, so a closing file stays open in it until its
// height has slid down to the header; an opening one opens at once and grows from the header.
export function useCollapseMotion(
  rootRef: RefObject<HTMLElement | null>,
  expanded: readonly string[],
  headerHeight: number,
): readonly string[] {
  const [shown, setShown] = useState<readonly string[]>(expanded);
  const next = reducedMotion()
    ? expanded
    : [...expanded, ...shown.filter((path) => !expanded.includes(path))];
  if (!sameList(next, shown)) setShown(next);

  const motions = useRef(new Map<string, Animation>());
  const previous = useRef(expanded);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = expanded;
    if (reducedMotion()) return;
    const root = rootRef.current;
    const slide = (host: HTMLElement, from: number, to: number) =>
      host.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: MOTION_MS,
        easing: easing(),
        fill: "forwards",
      });

    for (const path of expanded.filter((item) => !before.includes(item))) {
      const host = fileHost(root, path);
      if (!host) continue;
      const running = motions.current.get(path);
      const from = running ? host.offsetHeight : headerHeight;
      running?.cancel();
      const to = Math.max(from, visibleHeight(root, host, host.offsetHeight));
      const motion = slide(host, from, to);
      motions.current.set(path, motion);
      motion.onfinish = () => {
        motion.cancel();
        if (motions.current.get(path) === motion) motions.current.delete(path);
      };
    }

    for (const path of before.filter((item) => !expanded.includes(item))) {
      const host = fileHost(root, path);
      const running = motions.current.get(path);
      const header = fileHeader(root, path);
      const pinnedBy =
        host && header ? header.getBoundingClientRect().top - host.getBoundingClientRect().top : 0;
      if (root && pinnedBy > 0) root.scrollTop -= pinnedBy;
      const from = host ? visibleHeight(root, host, host.offsetHeight) : 0;
      running?.cancel();
      motions.current.delete(path);
      if (!host) {
        setShown((current) => current.filter((item) => item !== path));
        continue;
      }
      const motion = slide(host, from, headerHeight);
      motions.current.set(path, motion);
      motion.onfinish = () => {
        if (previous.current.includes(path)) return;
        setShown((current) => current.filter((item) => item !== path));
      };
    }
  }, [expanded, headerHeight, rootRef]);

  useLayoutEffect(() => {
    for (const [path, motion] of motions.current) {
      if (shown.includes(path) || motion.playState !== "finished") continue;
      motion.cancel();
      motions.current.delete(path);
    }
  }, [shown]);

  return shown;
}
