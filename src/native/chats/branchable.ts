import type { Project, Session } from "@native/db/types";
import { chatDir, chatNotesPath } from "@native/chats/paths";
import { isGitCheckout } from "@native/git/git";

export function branchable(session: Session, codeProject: Project | null): boolean {
  return session.kind === "chat" && codeProject !== null && isGitCheckout(codeProject.path);
}

export const wasConversation = (session: Session): boolean =>
  session.kind === "worktree" && session.notesPath === chatNotesPath(session.id);

export function filesFolder(session: Session): string | null {
  if (wasConversation(session)) return chatDir(session.projectId, session.id);
  return session.kind === "chat" && session.worktreePath ? session.worktreePath : null;
}
