import { MAX_FRAME_BYTES } from "./bridge-methods";

export { MAX_FRAME_BYTES };
const MAX_WATCHED = 50;
const NEX_FILE = "nex-file://";

export type ClientFrame =
  | { t: "call"; id: number; method: string; args: unknown[]; stop: boolean }
  | { t: "watch"; sessionIds: string[] }
  | { t: "visible"; visible: boolean };

export type ServerFrame =
  | { t: "result"; id: number; ok: true; value: unknown }
  | { t: "result"; id: number; ok: false; error: string }
  | { t: "event"; channel: string; payload: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function parseClientFrame(text: string): ClientFrame | null {
  if (Buffer.byteLength(text) > MAX_FRAME_BYTES) return null;
  const frame = parseJson(text);
  if (!isRecord(frame)) return null;
  switch (frame.t) {
    case "call":
      if (!Number.isSafeInteger(frame.id) || typeof frame.method !== "string") return null;
      if (frame.args !== undefined && !Array.isArray(frame.args)) return null;
      return {
        t: "call",
        id: frame.id as number,
        method: frame.method,
        args: (frame.args as unknown[] | undefined) ?? [],
        stop: frame.stop === true,
      };
    case "watch":
      if (!Array.isArray(frame.sessionIds)) return null;
      if (frame.sessionIds.length > MAX_WATCHED) return null;
      if (!frame.sessionIds.every((id) => typeof id === "string")) return null;
      return { t: "watch", sessionIds: frame.sessionIds as string[] };
    case "visible":
      return typeof frame.visible === "boolean" ? { t: "visible", visible: frame.visible } : null;
    default:
      return null;
  }
}

export const serializeFrame = (frame: ServerFrame) => JSON.stringify(frame);

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function phoneFileUrl(path: string): string {
  const segments = path.split("/").filter(Boolean);
  return `/nex-file/${segments.map((segment) => encodeURIComponent(safeDecode(segment))).join("/")}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function rewriteNexFileUrls(value: unknown): unknown {
  if (typeof value === "string") {
    return value.startsWith(NEX_FILE) ? phoneFileUrl(value.slice(NEX_FILE.length)) : value;
  }
  if (Array.isArray(value)) return value.map(rewriteNexFileUrls);
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, rewriteNexFileUrls(item)]),
    );
  }
  return value;
}

export const TRANSCRIPT_TAIL_BYTES = 4 * 1024 * 1024;

export function tailTranscript(value: unknown, maxBytes = TRANSCRIPT_TAIL_BYTES): unknown {
  if (!isRecord(value) || !Array.isArray(value.entries)) return value;
  const entries = value.entries as unknown[];
  let bytes = 0;
  let first = entries.length;
  while (first > 0) {
    const size = Buffer.byteLength(JSON.stringify(entries[first - 1]) ?? "");
    if (bytes + size > maxBytes && first < entries.length) break;
    bytes += size;
    first -= 1;
  }
  return first === 0 ? value : { ...value, entries: entries.slice(first) };
}
