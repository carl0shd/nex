export type Attention = "focused" | "visible" | "background" | "hidden";

export function attentionFor({
  windowVisible,
  focused,
  visible,
}: {
  windowVisible: boolean;
  focused: boolean;
  visible: boolean;
}): Attention {
  if (!windowVisible) return "hidden";
  if (focused) return "focused";
  return visible ? "visible" : "background";
}

export function isLive(attention: Attention): boolean {
  return attention === "focused" || attention === "visible";
}

export function sameIds(current: ReadonlySet<string>, ids: readonly string[]): boolean {
  const next = new Set(ids);
  return next.size === current.size && [...next].every((id) => current.has(id));
}
