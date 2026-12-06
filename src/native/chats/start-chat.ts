import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import { dirname } from "path";
import * as agentAccountRepo from "@native/db/repositories/agent-account.repo";
import * as agentRepo from "@native/db/repositories/agent.repo";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import type { Project, Session, StartChatInput } from "@native/db/types";
import { saveAgentSettings } from "@native/agents/agent-settings";
import { chatDir, chatNotesPath } from "@native/chats/paths";
import { publishSession } from "@native/chats/session-events";
import { createPrimaryTerminal } from "@native/git/start-work";

function chatProject(workspaceId: string, projectId?: string): Project {
  const chosen = projectId ? projectRepo.getById(projectId) : null;
  if (chosen && chosen.kind === "code" && chosen.workspaceId === workspaceId) return chosen;
  return projectRepo.ensureGeneral(workspaceId);
}

export async function startChat(input: StartChatInput): Promise<Session> {
  const project = chatProject(input.workspaceId, input.projectId);
  const scopeId = project.kind === "code" ? project.id : input.workspaceId;
  const id = randomUUID();
  const folder = chatDir(scopeId, id);
  const notesPath = chatNotesPath(id);
  await mkdir(folder, { recursive: true });
  await mkdir(dirname(notesPath), { recursive: true });
  await writeFile(notesPath, "");

  const agentId = input.agentId ?? agentRepo.getAll()[0]?.id;
  const accountId =
    input.accountId ?? (agentId ? agentAccountRepo.getDefault(agentId)?.id : undefined);
  const session = sessionRepo.create({
    id,
    kind: "chat",
    projectId: project.id,
    agentId,
    accountId,
    name: `chat-${id.slice(0, 8)}`,
    title: input.title,
    branch: "",
    baseBranch: "",
    worktreePath: folder,
    notesPath,
    symlinks: [],
    envOff: true,
    parentId: input.parentId,
    savedAgentId: input.savedAgentId,
    runTrigger: input.runTrigger,
    runLate: input.runLate,
  });
  if (input.agentSettings) saveAgentSettings(session.id, input.agentSettings);
  createPrimaryTerminal(session, input.prompt, input.resumeClaudeSession);
  publishSession(session.id);
  return session;
}
