import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import type { RunSavedAgentInput, Session } from "@native/db/types";
import { DEFAULT_AGENT_SETTINGS } from "@native/agents/agent-settings";
import { startChat } from "@native/chats/start-chat";
import { readPreferences } from "@native/main/preferences";

const TITLE_LENGTH = 80;

export async function runSavedAgent(input: RunSavedAgentInput): Promise<Session> {
  const agent = savedAgentRepo.getById(input.agentId);
  if (!agent) throw new Error(`Agent not found: ${input.agentId}`);
  const prefs = readPreferences();
  const projectId =
    input.projectId === undefined ? (agent.projectId ?? undefined) : (input.projectId ?? undefined);
  return startChat({
    workspaceId: agent.workspaceId,
    projectId,
    title: input.message.slice(0, TITLE_LENGTH),
    accountId: agent.accountId ?? undefined,
    prompt: input.message,
    agentSettings: {
      model: agent.model || prefs.model || DEFAULT_AGENT_SETTINGS.model,
      effort: agent.effort || prefs.effort || DEFAULT_AGENT_SETTINGS.effort,
      mode: agent.mode || prefs.permissions || DEFAULT_AGENT_SETTINGS.mode,
    },
    savedAgentId: agent.id,
    parentId: input.parentId,
    runTrigger: input.trigger ?? "manual",
    runLate: input.late,
  });
}
