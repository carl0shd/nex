import type { SidebarEntry, WorkspaceMark } from "@/components/sidebar/types";

export const STRIP_PEEK_PX = 62;
export const STRIP_CARD_MAX = "--strip-card-max";

export function stripCardMaxWidth(min: number): string {
  return `max(${min}px, var(${STRIP_CARD_MAX}, 100vw))`;
}

export interface WorkspaceGroup<T> {
  workspace: WorkspaceMark;
  items: T[];
}

export function groupByWorkspace<T extends { id: string }>(
  items: readonly T[],
  entries: readonly Pick<SidebarEntry, "id" | "workspace">[],
): WorkspaceGroup<T>[] {
  const owner = new Map(entries.map((entry) => [entry.id, entry.workspace.id]));
  const workspaces = [...new Map(entries.map((entry) => [entry.workspace.id, entry.workspace]))];
  return workspaces
    .map(([id, workspace]) => ({
      workspace,
      items: items.filter((item) => owner.get(item.id) === id),
    }))
    .filter((group) => group.items.length > 0);
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function placeSubset(all: readonly string[], subset: readonly string[]): string[] {
  const members = new Set(subset);
  let next = 0;
  return all.map((id) => (members.has(id) ? subset[next++] : id));
}

export interface StripSlot {
  left: number;
  width: number;
}

const SWAP_OVERLAP = 0.7;

export function dropIndex(slots: readonly StripSlot[], from: number, dx: number): number {
  const left = slots[from].left + dx;
  const right = left + slots[from].width;
  let to = from;
  slots.forEach((other, index) => {
    const reach = other.width * SWAP_OVERLAP;
    if (index < from && left < other.left + other.width - reach) to = Math.min(to, index);
    if (index > from && right > other.left + reach) to = Math.max(to, index);
  });
  return to;
}
