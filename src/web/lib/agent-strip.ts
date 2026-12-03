import type { SidebarWorkspace } from "@/components/sidebar/types";

export const STRIP_PEEK_PX = 62;
export const STRIP_CARD_MAX = "--strip-card-max";

export function stripCardMaxWidth(min: number): string {
  return `max(${min}px, var(${STRIP_CARD_MAX}, 100vw))`;
}

export interface WorkspaceGroup<T> {
  workspace: SidebarWorkspace;
  items: T[];
}

export function groupByWorkspace<T extends { id: string }>(
  items: readonly T[],
  workspaces: readonly SidebarWorkspace[],
): WorkspaceGroup<T>[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return workspaces
    .map((workspace) => ({
      workspace,
      items: workspace.projects
        .flatMap((project) => project.tasks)
        .flatMap((task) => byId.get(task.id) ?? []),
    }))
    .filter((group) => group.items.length > 0);
}
