import type { SidebarEntry, SidebarTaskStatus } from "@/components/sidebar/types";
import { shortAge } from "@/lib/sidebar-model";

export interface TaskStatusItem {
  id: string;
  title: string;
  project: string;
  status: SidebarTaskStatus;
  age: string;
}

const STATUS_ORDER: Record<SidebarTaskStatus, number> = { waiting: 0, running: 1, idle: 2 };

export const byStatus = (a: Pick<TaskStatusItem, "status">, b: Pick<TaskStatusItem, "status">) =>
  STATUS_ORDER[a.status] - STATUS_ORDER[b.status];

export function taskStatusItems(
  entries: readonly Pick<
    SidebarEntry,
    "id" | "title" | "status" | "openedAt" | "project" | "workspace" | "quiet"
  >[],
  now: number,
  askingIds: ReadonlySet<string> = new Set(),
): TaskStatusItem[] {
  return entries
    .filter((entry) => !entry.quiet)
    .map((entry) => {
      const status = askingIds.has(entry.id) ? "waiting" : entry.status;
      return {
        id: entry.id,
        title: entry.title,
        project: entry.project ?? entry.workspace.name,
        status,
        age: status === "waiting" ? "" : shortAge(entry.openedAt, now),
      };
    })
    .toSorted(byStatus);
}

export function statusCounts(items: readonly Pick<TaskStatusItem, "status">[]) {
  const count = (status: SidebarTaskStatus) =>
    items.filter((item) => item.status === status).length;
  return { working: count("running"), waiting: count("waiting"), idle: count("idle") };
}

type StatusEntry = Parameters<typeof taskStatusItems>[0][number] & Pick<SidebarEntry, "kind">;

export function conversationCounts(
  entries: readonly StatusEntry[],
  now: number,
  askingIds: ReadonlySet<string> = new Set(),
) {
  const counts = (onBranch: boolean) =>
    statusCounts(
      taskStatusItems(
        entries.filter((entry) => (entry.kind === "task") === onBranch),
        now,
        askingIds,
      ),
    );
  return { conversations: counts(false), branches: counts(true) };
}
