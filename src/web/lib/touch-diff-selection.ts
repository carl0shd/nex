import type { DiffSelection } from "@/components/changes/diff-list";
import type { DiffSide } from "@/lib/diff-range";

export interface DiffTap {
  path: string;
  line: number;
  side?: DiffSide;
}

const single = (tap: DiffTap): DiffSelection => ({
  path: tap.path,
  range: { start: tap.line, end: tap.line, side: tap.side, endSide: tap.side },
});

export function nextSelection(prev: DiffSelection | null, tap: DiffTap): DiffSelection {
  if (!prev || prev.path !== tap.path) return single(tap);
  const { start, end, side } = prev.range;
  if (start !== end) return single(tap);
  return { path: tap.path, range: { start, end: tap.line, side, endSide: tap.side } };
}

export function touchSelection(
  prev: DiffSelection | null,
  next: DiffSelection | null,
): DiffSelection | null {
  if (!next) return null;
  const { start, end, endSide, side } = next.range;
  if (start !== end || next.text) return next;
  return nextSelection(prev, { path: next.path, line: end, side: endSide ?? side });
}
