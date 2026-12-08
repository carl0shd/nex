export type HeldContent = string | Record<string, unknown>[];

export const heldTurnIsClean = (result: Record<string, unknown>, interrupted: boolean): boolean =>
  !interrupted && result.is_error !== true;

export function prefixMessage(content: HeldContent, prefix: string): HeldContent {
  if (typeof content === "string") return `${prefix}\n\n${content}`;
  const first = content.findIndex(
    (block) => block.type === "text" && typeof block.text === "string",
  );
  if (first === -1) return [{ type: "text", text: prefix }, ...content];
  return content.map((block, index) =>
    index === first ? { ...block, text: `${prefix}\n\n${String(block.text)}` } : block,
  );
}
