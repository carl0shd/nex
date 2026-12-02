export type TextRange = { from: number; to: number };

export type UltracodeSegment = { text: string; ultracode: boolean };

export function ultracodeRanges(text: string): TextRange[] {
  return [...text.matchAll(/\bultracode\b/gi)].map((match) => ({
    from: match.index,
    to: match.index + match[0].length,
  }));
}

export function splitUltracode(text: string): UltracodeSegment[] {
  const segments: UltracodeSegment[] = [];
  let at = 0;
  for (const { from, to } of ultracodeRanges(text)) {
    if (from > at) segments.push({ text: text.slice(at, from), ultracode: false });
    segments.push({ text: text.slice(from, to), ultracode: true });
    at = to;
  }
  if (at < text.length) segments.push({ text: text.slice(at), ultracode: false });
  return segments;
}
