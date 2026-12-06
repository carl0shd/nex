import { existsSync, statSync } from "fs";
import { join } from "path";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { Project, Session, StartWorkInput } from "@native/db/types";
import { readAgentSettings } from "@native/agents/agent-settings";
import { transcriptPath } from "@native/agents/transcript";
import { publishSession } from "@native/chats/session-events";
import { sessionPlace } from "@native/chats/session-place";
import { isGitRepo, refExists } from "@native/git/git";
import { startWork } from "@native/git/start-work";
import { sendNexCommand } from "@native/nex-mcp/broadcast";
import { cleanTitle, handoffSlug, nameCandidates } from "@native/nex-mcp/tool-text";

export const HANDOFF_TITLE = "Task from chat";

async function nameTaken(project: Project, name: string, git: boolean): Promise<boolean> {
  if (sessionRepo.getByName(name, project.id)) return true;
  if (!git) return false;
  if (existsSync(join(project.path, ".worktrees", name))) return true;
  const prefix = project.branchPrefix.replace(/\/+$/, "");
  const branch = prefix ? `${prefix}/${name}` : name;
  return refExists(project.path, `refs/heads/${branch}`);
}

async function freeName(project: Project, title: string): Promise<string> {
  const git = await isGitRepo(project.path);
  for (const name of nameCandidates(handoffSlug(title))) {
    if (!(await nameTaken(project, name, git))) return name;
  }
  throw new Error("No free name for the task");
}

function conversationOf(chat: Session, title: string): StartWorkInput["resumeClaudeSession"] {
  const terminal = terminalRepo
    .getBySession(chat.id)
    .find((item) => item.type === "agent" && item.agentSessionId);
  const path = terminal ? transcriptPath(terminal.id) : null;
  if (!terminal?.agentSessionId || !path || !existsSync(path)) return undefined;
  return { id: terminal.agentSessionId, title, updatedAt: statSync(path).mtimeMs, path };
}

function targetProject(chat: Session, workspaceId: string, projectId?: string): Project {
  const project = projectId ? projectRepo.getById(projectId) : null;
  if (!project) throw new Error("Pick a project for the task");
  if (project.kind !== "code" || project.workspaceId !== workspaceId) {
    throw new Error("The task's project must be in the chat's workspace");
  }
  if (chat.kind !== "chat") throw new Error("Only a chat can be handed off");
  return project;
}

export async function chatToTask(
  sessionId: string,
  input: { title?: string; projectId?: string; message?: string },
): Promise<Session> {
  const place = sessionPlace(sessionId);
  if (!place) throw new Error("This chat no longer exists");
  const { session: chat, workspaceId, codeProject } = place;
  const project = targetProject(chat, workspaceId, input.projectId ?? codeProject?.id);
  const title = cleanTitle(input.title ?? "") || chat.title || HANDOFF_TITLE;

  const task = await startWork({
    projectId: project.id,
    name: await freeName(project, title),
    title,
    agentId: chat.agentId ?? undefined,
    accountId: chat.accountId ?? undefined,
    prompt: input.message?.trim() || undefined,
    agentSettings: readAgentSettings(chat.id),
    resumeClaudeSession: conversationOf(chat, title),
  });
  publishSession(task.id);
  sendNexCommand({ type: "open-task", sessionId: task.id });
  return task;
}
