export interface AttentionReport {
  focused: string | null;
  visible: string[];
  windowVisible: boolean;
}

const NOTHING: AttentionReport = { focused: null, visible: [], windowVisible: false };

export type SessionTier = "focused" | "visible" | "background" | "hidden";

let report = NOTHING;
let liveIds: ReadonlySet<string> = new Set();
let windowShown = false;
let signature = "";
const listeners = new Set<() => void>();

const windowLive = () => windowShown && report.windowVisible;

function recompute() {
  const next = windowLive()
    ? new Set([...report.visible, ...(report.focused ? [report.focused] : [])])
    : new Set<string>();
  const nextSignature = `${windowLive()}\0${windowLive() ? report.focused : ""}\0${[...next].sort().join("\0")}`;
  if (nextSignature === signature) return;
  signature = nextSignature;
  liveIds = next;
  for (const listener of listeners) listener();
}

function sanitize(input: unknown): AttentionReport {
  const value = (input ?? {}) as Partial<AttentionReport>;
  return {
    focused: typeof value.focused === "string" ? value.focused : null,
    visible: Array.isArray(value.visible)
      ? value.visible.filter((id): id is string => typeof id === "string")
      : [],
    windowVisible: value.windowVisible === true,
  };
}

export function setAttention(input: unknown): void {
  report = sanitize(input);
  recompute();
}

export function resetAttention(): void {
  report = NOTHING;
  recompute();
}

export function setWindowShown(shown: boolean): void {
  windowShown = shown;
  recompute();
}

export function isSessionLive(sessionId: string): boolean {
  return liveIds.has(sessionId);
}

export const isWindowLive = (): boolean => windowLive();

export const liveSessionIds = (): ReadonlySet<string> => liveIds;

export function sessionTier(sessionId: string): SessionTier {
  if (!windowLive()) return "hidden";
  if (report.focused === sessionId) return "focused";
  return liveIds.has(sessionId) ? "visible" : "background";
}

export function onAttentionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
