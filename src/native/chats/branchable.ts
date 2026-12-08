import type { Project, Session } from "@native/db/types";
import { chatNotesPath } from "@native/chats/paths";
import { isGitCheckout } from "@native/git/git";

export function branchable(session: Session, codeProject: Project | null): boolean {
  return session.kind === "chat" && codeProject !== null && isGitCheckout(codeProject.path);
}

export const wasConversation = (session: Session): boolean =>
  session.kind === "worktree" && session.notesPath === chatNotesPath(session.id);
