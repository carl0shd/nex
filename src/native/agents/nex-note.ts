import type { SpawnContext } from "@native/agents/spawn-plan";

function placeLine(context: SpawnContext): string {
  const { session, project, codeProject } = context;
  const cwd = session.worktreePath;
  if (session.kind === "worktree") {
    return `Your working folder is a git worktree of the project ${project.name}, on a branch of its own started from ${session.baseBranch}. Nex shows your changes, a shell, notes and a browser next to this conversation.`;
  }
  if (session.kind === "folder") {
    return `Your working folder is the project ${project.name} itself, which is not a git repository.`;
  }
  if (!codeProject) {
    return `This chat has no project. Your working folder, ${cwd}, belongs to this chat: files you create there show up in its Files tab.`;
  }
  return `This chat is about the project ${codeProject.name} at ${codeProject.path}. That is the user's real checkout, not a worktree: read it freely and ask before you change anything in it. Files you create in your working folder, ${cwd}, show up in the chat's Files tab.`;
}

export function nexNote(context: SpawnContext, workspaceName?: string): string {
  const { session } = context;
  const kind = session.kind === "chat" ? "chat" : "task";
  const where = workspaceName ? ` in the ${workspaceName} workspace` : "";
  const automatic = session.runTrigger === "schedule" || session.runTrigger === "interval";
  return [
    `You are running inside Nex, a macOS app where the user runs many Claude conversations side by side. This conversation is a ${kind}${where}.`,
    placeLine(context),
    automatic &&
      "This is an automatic run. Do the check and stop. If something needs the user, tell them with the notify tool; if nothing does, say so in one line.",
    session.parentId &&
      "Another conversation in Nex started you. Your final answer is sent back to it.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
