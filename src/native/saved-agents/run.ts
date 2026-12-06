import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as settingsRepo from "@native/db/repositories/settings.repo";
import type { RunSavedAgentInput, SavedAgent, Session } from "@native/db/types";
import { DEFAULT_AGENT_SETTINGS } from "@native/agents/agent-settings";
import { mcpStatus, mcpToggle, sendToAgent, type AgentMessage } from "@native/agents/agent-runner";
import { startChat } from "@native/chats/start-chat";
import { readPreferences } from "@native/main/preferences";
import { NEX_MCP_SERVER } from "@native/nex-mcp/registry";
import { serversToTurnOff } from "@native/saved-agents/connector-limit";
import { firstLine } from "@native/saved-agents/relay";

const connectorsOffKey = (sessionId: string) => `connectorsOff:${sessionId}`;

export function connectorsTurnedOff(sessionId: string): string[] {
  return settingsRepo.get<string[]>(connectorsOffKey(sessionId), []);
}

async function limitConnectors(sessionId: string, allowed: readonly string[]) {
  const off = serversToTurnOff(await mcpStatus(sessionId), [...allowed, NEX_MCP_SERVER]);
  for (const name of off) await mcpToggle(sessionId, name, false);
  settingsRepo.set(connectorsOffKey(sessionId), off);
}

function send(sessionId: string, message: AgentMessage) {
  try {
    sendToAgent(sessionId, message);
  } catch (error) {
    console.warn("Couldn't start the agent:", error);
  }
}

function sendAfterConnectors(
  sessionId: string,
  allowed: readonly string[] | null,
  message: AgentMessage | null,
) {
  const limited = allowed
    ? limitConnectors(sessionId, allowed).catch((error: unknown) =>
        console.warn("Couldn't limit the agent's connectors:", error),
      )
    : Promise.resolve();
  void limited.finally(() => {
    if (message) send(sessionId, message);
  });
}

function settingsFor(agent: SavedAgent, input: RunSavedAgentInput) {
  if (input.agentSettings) return input.agentSettings;
  const prefs = readPreferences();
  return {
    model: agent.model || prefs.model || DEFAULT_AGENT_SETTINGS.model,
    effort: agent.effort || prefs.effort || DEFAULT_AGENT_SETTINGS.effort,
    mode: agent.mode || prefs.permissions || DEFAULT_AGENT_SETTINGS.mode,
  };
}

export async function runSavedAgent(input: RunSavedAgentInput): Promise<Session> {
  const agent = savedAgentRepo.getById(input.agentId);
  if (!agent) throw new Error(`Agent not found: ${input.agentId}`);
  const projectId =
    input.projectId === undefined ? (agent.projectId ?? undefined) : (input.projectId ?? undefined);
  const message = input.message.trim();
  const first: AgentMessage | null = input.content ?? (message || null);
  const sendsItself = agent.mcpServers !== null || input.content !== undefined;
  const session = await startChat({
    workspaceId: agent.workspaceId,
    projectId,
    title: input.title || firstLine(message) || agent.name,
    accountId: agent.accountId ?? undefined,
    prompt: sendsItself ? undefined : message || undefined,
    agentSettings: settingsFor(agent, input),
    savedAgentId: agent.id,
    parentId: input.parentId,
    runTrigger: input.trigger ?? "manual",
    runLate: input.late,
  });
  if (sendsItself) sendAfterConnectors(session.id, agent.mcpServers, first);
  return session;
}
