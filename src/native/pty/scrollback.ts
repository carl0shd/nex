export interface PtyMark {
  epoch: number;
  end: number;
}

export interface PtyReplay extends PtyMark {
  data: string;
  alive: boolean;
  reset: boolean;
}

export const MAX_SCROLLBACK = 1_000_000;
const TRIM_AT = 1_500_000;

export function trimScrollback(buffer: string): string {
  if (buffer.length <= TRIM_AT) return buffer;
  const overflow = buffer.length - MAX_SCROLLBACK;
  const newline = buffer.indexOf("\n", overflow);
  return newline === -1 ? buffer.slice(overflow) : buffer.slice(newline + 1);
}

export function isPtyMark(value: unknown): value is PtyMark {
  if (!value || typeof value !== "object") return false;
  const { epoch, end } = value as Partial<PtyMark>;
  return Number.isSafeInteger(epoch) && Number.isSafeInteger(end);
}

export function replaySince(
  buffer: string,
  mark: PtyMark,
  since: PtyMark | null,
): { data: string; reset: boolean } {
  const start = mark.end - buffer.length;
  if (!since || since.epoch !== mark.epoch || since.end < start || since.end > mark.end) {
    return { data: buffer, reset: true };
  }
  return { data: buffer.slice(since.end - start), reset: false };
}

export function takeUnseen(
  seen: PtyMark | null,
  data: string,
  mark: PtyMark,
): { fresh: string; seen: PtyMark | null } {
  if (!seen || seen.epoch !== mark.epoch) return { fresh: data, seen: mark };
  if (mark.end <= seen.end) return { fresh: "", seen };
  const start = mark.end - data.length;
  return { fresh: start >= seen.end ? data : data.slice(seen.end - start), seen: mark };
}
