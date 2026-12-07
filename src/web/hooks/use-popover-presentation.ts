import { useSyncExternalStore } from "react";

export type PopoverPresentation = "popover" | "sheet";

const COARSE = "(pointer: coarse)";
let forced: PopoverPresentation | null = null;

export function forcePopoverPresentation(presentation: PopoverPresentation): void {
  forced = presentation;
}

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(COARSE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const coarse = () => window.matchMedia(COARSE).matches;

export function usePopoverPresentation(): PopoverPresentation {
  const touch = useSyncExternalStore(subscribe, coarse, () => false);
  return forced ?? (touch ? "sheet" : "popover");
}
