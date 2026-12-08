import type { SpawnContext } from "@native/agents/spawn-plan";

function placeLine(context: SpawnContext, branchable: boolean): string {
  const { session, project, codeProject } = context;
  const cwd = session.worktreePath;
  if (session.kind === "worktree") {
    return `Your working folder is a git worktree of the project ${project.name}, on a branch of its own started from ${session.baseBranch}. Nex shows your changes, a shell, notes and a browser next to this conversation. Never edit ${project.path} outside your working folder.`;
  }
  if (session.kind === "folder") {
    return `Your working folder is the project ${project.name} itself, which is not a git repository.`;
  }
  if (!codeProject) {
    return `This conversation has no project. Your working folder, ${cwd}, belongs to this conversation: files you create there show up in its Files tab.`;
  }
  if (branchable) {
    const prefix = codeProject.branchPrefix.replace(/^\/+|\/+$/g, "");
    const prefixLine = prefix ? `; branches here start with ${prefix}/, which Nex adds` : "";
    return `This conversation is about the project ${codeProject.name} at ${codeProject.path}. That is the user's main checkout: read it freely, run read-only commands in it and never change it. Nex blocks Edit and Write there; don't get around that with Bash. When the work needs a code change, a commit or a pull request, call start_branch yourself, without asking the user to do it: Nex creates a worktree on a new branch and moves this conversation into it. Name the branch from what the conversation is about, short kebab-case${prefixLine}. Files you create in your working folder, ${cwd}, show in the Files tab.`;
  }
  return `This conversation is about the project ${codeProject.name} at ${codeProject.path}, a plain folder that isn't a git repository, so there is no branch to move to: work in it directly and put files meant for the project there. Files you create in your working folder, ${cwd}, show up in the conversation's Files tab.`;
}

export function nexNote(context: SpawnContext, workspaceName?: string, branchable = false): string {
  const { session } = context;
  const where = workspaceName ? ` It is in the ${workspaceName} workspace.` : "";
  const automatic = session.runTrigger === "schedule" || session.runTrigger === "interval";
  return [
    `You are running inside Nex, a macOS app where the user runs many Claude conversations side by side.${where}`,
    placeLine(context, branchable),
    automatic &&
      "This is an automatic run. Do the check and stop. If something needs the user, tell them with the notify tool; if nothing does, say so in one line.",
    session.parentId &&
      "Another conversation in Nex started you. Your final answer is sent back to it.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
