import type { Session } from "@native/db/types";

export function recentProjectId(
  sessions: readonly Pick<Session, "projectId" | "lastOpened">[],
  projectIds: readonly string[],
): string | null {
  const known = new Set(projectIds);
  const recent = sessions
    .filter((session) => known.has(session.projectId))
    .reduce<{ projectId: string; at: number } | null>((best, session) => {
      const at = Date.parse(session.lastOpened) || 0;
      return best && best.at >= at ? best : { projectId: session.projectId, at };
    }, null);
  return recent?.projectId ?? projectIds[0] ?? null;
}
