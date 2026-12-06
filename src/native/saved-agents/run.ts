import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import type { RunSavedAgentInput, Session } from "@native/db/types";
import { DEFAULT_AGENT_SETTINGS } from "@native/agents/agent-settings";
import { mcpStatus, mcpToggle, sendToAgent } from "@native/agents/agent-runner";
import { startChat } from "@native/chats/start-chat";
import { readPreferences } from "@native/main/preferences";
import { NEX_MCP_SERVER } from "@native/nex-mcp/registry";
import { firstLine } from "@native/saved-agents/relay";

async function limitConnectors(sessionId: string, allowed: readonly string[]) {
  const keep = new Set([...allowed.map((name) => name.toLowerCase()), NEX_MCP_SERVER]);
  for (const server of await mcpStatus(sessionId)) {
    if (keep.has(server.name.toLowerCase()) || server.status === "disabled") continue;
    await mcpToggle(sessionId, server.name, false);
  }
}

function sendAfterConnectors(sessionId: string, allowed: readonly string[], message: string) {
  void limitConnectors(sessionId, allowed)
    .catch((error) => console.warn("Couldn't limit the agent's connectors:", error))
    .finally(() => {
      try {
        sendToAgent(sessionId, message);
      } catch (error) {
        console.warn("Couldn't start the agent:", error);
      }
    });
}

export async function runSavedAgent(input: RunSavedAgentInput): Promise<Session> {
  const agent = savedAgentRepo.getById(input.agentId);
  if (!agent) throw new Error(`Agent not found: ${input.agentId}`);
  const prefs = readPreferences();
  const projectId =
    input.projectId === undefined ? (agent.projectId ?? undefined) : (input.projectId ?? undefined);
  const message = input.message.trim();
  const limited = agent.mcpServers !== null && message.length > 0;
  const session = await startChat({
    workspaceId: agent.workspaceId,
    projectId,
    title: firstLine(message) || agent.name,
    accountId: agent.accountId ?? undefined,
    prompt: limited ? undefined : message,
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
  if (limited) sendAfterConnectors(session.id, agent.mcpServers ?? [], message);
  return session;
}
