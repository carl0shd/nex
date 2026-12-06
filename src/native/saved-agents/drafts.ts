import * as agentScheduleRepo from "@native/db/repositories/agent-schedule.repo";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import type { AgentDraft, Session } from "@native/db/types";
import { readAgentSettings } from "@native/agents/agent-settings";
import { readTranscript } from "@native/agents/transcript";
import { sessionPlace } from "@native/chats/session-place";
import { startChat } from "@native/chats/start-chat";
import { nexToolName } from "@native/nex-mcp/registry";
import { firstUserText } from "@native/saved-agents/draft-input";

function interviewPrompt(projects: readonly string[]): string {
  const where = projects.length
    ? `The projects in this workspace are ${projects.join(", ")}.`
    : "This workspace has no projects yet, so the agent will work without one.";
  return [
    "I want to create a new agent in this workspace. Interview me to work out what it should do: ask one or two short questions at a time about its job, what it should look at, how it should report back, and whether it should also run by itself on a schedule or every few minutes.",
    where,
    `When you know enough, call the ${nexToolName("agent_draft")} tool with a name, an icon and a color, instructions written to the agent itself, and any schedules, so I can review everything in the New agent dialog before saving it.`,
  ].join("\n\n");
}

export function startAgentInterview(workspaceId: string): Promise<Session> {
  const projects = projectRepo.getByWorkspace(workspaceId).map((project) => project.name);
  return startChat({ workspaceId, title: "New agent", prompt: interviewPrompt(projects) });
}

function firstMessage(sessionId: string): string {
  const terminal = terminalRepo.getBySession(sessionId).find((item) => item.type === "agent");
  if (!terminal) return "";
  try {
    return firstUserText(readTranscript(terminal.id, null).entries);
  } catch {
    return "";
  }
}

export async function draftAgentFromChat(sessionId: string): Promise<AgentDraft> {
  const place = sessionPlace(sessionId);
  if (!place) throw new Error(`Chat not found: ${sessionId}`);
  const { session, workspaceId, codeProject } = place;
  const { model, effort, mode } = readAgentSettings(sessionId);
  const base = session.savedAgentId ? savedAgentRepo.getById(session.savedAgentId) : null;
  const personal = workspaceRepo.getById(workspaceId)?.kind === "personal";
  const draft: AgentDraft = {
    workspaceId: personal ? workspaceRepo.getAll()[0]?.id : workspaceId,
    name: session.title || session.name,
    model,
    effort,
    mode,
    projectId: codeProject?.id ?? null,
    accountId: session.accountId,
    instructions: firstMessage(sessionId),
  };
  if (!base) return draft;
  return {
    ...draft,
    name: base.name,
    icon: base.icon,
    color: base.color,
    instructions: base.instructions || draft.instructions,
    mcpServers: base.mcpServers,
    schedules: agentScheduleRepo
      .getByAgent(base.id)
      .map(({ kind, rule, prompt, enabled }) => ({ kind, rule, prompt, enabled })),
  };
}
