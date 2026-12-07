const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
const CONTINUES_BLOCK = /^(?:\s|[-*+](?:\s|$)|\d+[.)](?:\s|$)|>)/;
const MAY_CONTINUE = /^(?:$|[\s\d>*+-])/;
const RAW_HTML: readonly (readonly [RegExp, RegExp])[] = [
  [/^ {0,3}<(?:pre|script|style|textarea)(?=[\s>]|$)/i, /<\/(?:pre|script|style|textarea)>/i],
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<\?/, /\?>/],
  [/^ {0,3}<!\[CDATA\[/, /\]\]>/],
  [/^ {0,3}<![A-Za-z]/, />/],
];

function rawHtmlEnd(line: string): RegExp | null {
  for (const [start, end] of RAW_HTML) {
    const opened = line.match(start);
    if (opened) return end.test(line.slice(opened[0].length)) ? null : end;
  }
  return null;
}

export function settledLength(text: string): number {
  let settled = 0;
  let fence: string | null = null;
  let rawEnd: RegExp | null = null;
  let blankBefore = false;
  let start = 0;
  for (let end = text.indexOf("\n"); end !== -1; end = text.indexOf("\n", start)) {
    const line = text.slice(start, end);
    if (fence !== null) {
      const close = line.match(FENCE_CLOSE)?.[1];
      if (close && close[0] === fence[0] && close.length >= fence.length) fence = null;
      blankBefore = false;
    } else if (rawEnd !== null) {
      if (rawEnd.test(line)) rawEnd = null;
      blankBefore = false;
    } else if (line.trim() === "") {
      blankBefore = true;
    } else {
      if (blankBefore && !CONTINUES_BLOCK.test(line)) settled = start;
      blankBefore = false;
      fence = line.match(FENCE_OPEN)?.[1] ?? null;
      if (fence === null) rawEnd = rawHtmlEnd(line);
    }
    start = end + 1;
  }
  const last = text.slice(start);
  if (fence === null && rawEnd === null && blankBefore && !MAY_CONTINUE.test(last)) {
    settled = start;
  }
  return settled;
}
