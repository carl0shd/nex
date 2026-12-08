import type { Project, Session, Workspace } from "@native/db/types";

export interface PlaceSource {
  workspaces: readonly Workspace[];
  personalWorkspace?: Workspace | null;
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
  const workspace =
    source.workspaces.find((item) => item.id === workspaceId) ??
    (source.personalWorkspace?.id === workspaceId ? source.personalWorkspace : undefined);
  return workspace ? { workspace, project: code ?? null } : null;
}

export const isPersonal = (workspace: Pick<Workspace, "kind">) => workspace.kind === "personal";

export const isChat = (session: Pick<Session, "kind">) => session.kind === "chat";

export const wasConversation = (session: Pick<Session, "id" | "kind" | "notesPath">) =>
  session.kind === "worktree" && session.notesPath.endsWith(`/notes/${session.id}.md`);

export function filesFolder(
  session: Pick<Session, "id" | "kind" | "notesPath" | "projectId" | "worktreePath">,
): string {
  if (!wasConversation(session)) return session.worktreePath;
  const nexDir = session.notesPath.slice(0, -`/notes/${session.id}.md`.length);
  return `${nexDir}/chats/${session.projectId}/${session.id}`;
}

export const isAutomatic = (session: Pick<Session, "runTrigger">) =>
  session.runTrigger === "schedule" || session.runTrigger === "interval";
