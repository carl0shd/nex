import { useEffect, useState, type RefObject } from "react";
import type { RowSpan } from "@/lib/conversation-window";

const LAST_ROW = Number.MAX_SAFE_INTEGER;

function rowOf(node: Node, list: HTMLElement, outside: number): number | null {
  if (!list.contains(node)) return outside;
  const element = node instanceof Element ? node : node.parentElement;
  const row = element?.closest<HTMLElement>("[data-index]");
  return row && list.contains(row) ? Number(row.dataset.index) : null;
}

const sameSpan = (a: RowSpan | null, b: RowSpan) => a?.first === b.first && a.last === b.last;

export function useSelectedRows(
  listRef: RefObject<HTMLElement | null>,
  enabled: boolean,
): RowSpan | null {
  const [span, setSpan] = useState<RowSpan | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const update = () => {
      const list = listRef.current;
      const selection = document.getSelection();
      if (
        !list ||
        !selection ||
        selection.isCollapsed ||
        selection.rangeCount === 0 ||
        !selection.containsNode(list, true)
      ) {
        setSpan(null);
        return;
      }
      const range = selection.getRangeAt(0);
      const first = rowOf(range.startContainer, list, 0);
      const last = rowOf(range.endContainer, list, LAST_ROW);
      if (first === null || last === null) return;
      const next = { first: Math.min(first, last), last: Math.max(first, last) };
      setSpan((kept) => (sameSpan(kept, next) ? kept : next));
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, [enabled, listRef]);

  return enabled ? span : null;
}
