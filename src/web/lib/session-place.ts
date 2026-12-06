import type { Project, Session, Workspace } from "@native/db/types";

export interface PlaceSource {
  workspaces: readonly Workspace[];
  projects: readonly Project[];
  generalProjects: readonly Project[];
}

export function sessionPlace(
  session: Pick<Session, "projectId">,
  source: PlaceSource,
): { workspace: Workspace; project: Project | null } | null {
  const code = source.projects.find((project) => project.id === session.projectId);
  const general = code
    ? undefined
    : source.generalProjects.find((project) => project.id === session.projectId);
  const workspaceId = (code ?? general)?.workspaceId;
  const workspace = source.workspaces.find((item) => item.id === workspaceId);
  return workspace ? { workspace, project: code ?? null } : null;
}

export const isChat = (session: Pick<Session, "kind">) => session.kind === "chat";

export const isAutomatic = (session: Pick<Session, "runTrigger">) =>
  session.runTrigger === "schedule" || session.runTrigger === "interval";
