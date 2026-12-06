import * as projectRepo from "@native/db/repositories/project.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import type { Project, Session } from "@native/db/types";

export interface SessionPlace {
  session: Session;
  project: Project;
  workspaceId: string;
  codeProject: Project | null;
}

export function sessionPlace(sessionId: string): SessionPlace | null {
  const session = sessionRepo.getById(sessionId);
  const project = session ? projectRepo.getById(session.projectId) : null;
  if (!session || !project) return null;
  return {
    session,
    project,
    workspaceId: project.workspaceId,
    codeProject: project.kind === "general" ? null : project,
  };
}
