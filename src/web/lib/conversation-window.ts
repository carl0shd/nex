import type { ConversationItem } from "@/lib/transcript";

export const WINDOW_AFTER_ITEMS = 40;

const LINE_PX = 20;
const PROSE_CHARS_PER_LINE = 95;
const BUBBLE_CHARS_PER_LINE = 70;
const BLOCK_ROW_PX = 28;
const OUTPUT_LINE_PX = 18;
const COMMAND_OUTPUT_LINES = 16;

function wrappedLines(text: string, perLine: number): number {
  return text
    .split("\n")
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0);
}

export function estimateItemHeight(item: ConversationItem): number {
  switch (item.kind) {
    case "user":
      return 24 + wrappedLines(item.text, BUBBLE_CHARS_PER_LINE) * LINE_PX + (item.images ? 76 : 0);
    case "text":
      return wrappedLines(item.text, PROSE_CHARS_PER_LINE) * LINE_PX;
    case "todos":
      return BLOCK_ROW_PX + item.todos.length * 24;
    case "command": {
      const lines = item.output?.split("\n").length ?? 0;
      return (
        BLOCK_ROW_PX + (lines > 1 ? Math.min(lines, COMMAND_OUTPUT_LINES) * OUTPUT_LINE_PX : 0)
      );
    }
    case "limit":
      return 140;
    case "signedOut":
      return 90;
    default:
      return BLOCK_ROW_PX;
  }
}

export interface RowExtras {
  gap: number;
  inserts: number;
  summary: boolean;
  changes: boolean;
}

const INSERT_PX = 42;
const SUMMARY_PX = 30;
const CHANGES_PX = 46;

const extrasHeight = (extras: RowExtras) =>
  extras.gap +
  extras.inserts * INSERT_PX +
  (extras.summary ? SUMMARY_PX : 0) +
  (extras.changes ? CHANGES_PX : 0);

export function estimateRowHeight(row: ConversationItem | "fold", extras: RowExtras): number {
  return (row === "fold" ? BLOCK_ROW_PX : estimateItemHeight(row)) + extrasHeight(extras);
}

export function alwaysShownFrom(
  heights: readonly number[],
  minRows: number,
  minPx: number,
): number {
  let from = heights.length;
  let covered = 0;
  while (from > 0 && (heights.length - from < minRows || covered < minPx)) {
    from -= 1;
    covered += heights[from];
  }
  return from;
}

export interface RowSpan {
  first: number;
  last: number;
}

export function shownIndexes(
  range: readonly number[],
  from: number,
  count: number,
  kept: RowSpan | null = null,
): number[] {
  const above = new Set(range.filter((index) => index < from && index < count));
  if (kept) {
    const end = Math.min(kept.last, from - 1, count - 1);
    for (let index = Math.max(0, kept.first); index <= end; index++) above.add(index);
  }
  const shown = [...above].sort((a, b) => a - b);
  for (let index = Math.max(0, from); index < count; index++) shown.push(index);
  return shown;
}

export type WindowSlot =
  | { kind: "row"; index: number }
  | { kind: "gap"; key: string; size: number };

export function windowSlots(
  indexes: readonly number[],
  bounds: (index: number) => { start: number; end: number },
  top: number,
  bottom: number,
): WindowSlot[] {
  const slots: WindowSlot[] = [];
  let cursor = top;
  for (const index of indexes) {
    const { start, end } = bounds(index);
    if (start > cursor) slots.push({ kind: "gap", key: `gap-${index}`, size: start - cursor });
    slots.push({ kind: "row", index });
    cursor = Math.max(cursor, end);
  }
  if (bottom > cursor) slots.push({ kind: "gap", key: "gap-end", size: bottom - cursor });
  return slots;
}
