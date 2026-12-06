import type { AgentDraft, Session } from "@native/db/types";
import { readAgentSettings } from "@native/agents/agent-settings";
import { sessionPlace } from "@native/chats/session-place";
import { startChat } from "@native/chats/start-chat";

export function startAgentInterview(workspaceId: string): Promise<Session> {
  return startChat({ workspaceId, title: "New agent" });
}

export async function draftAgentFromChat(sessionId: string): Promise<AgentDraft> {
  const place = sessionPlace(sessionId);
  if (!place) throw new Error(`Chat not found: ${sessionId}`);
  const { model, effort, mode } = readAgentSettings(sessionId);
  return {
    workspaceId: place.workspaceId,
    name: place.session.title || place.session.name,
    model,
    effort,
    mode,
    projectId: place.codeProject?.id ?? null,
    accountId: place.session.accountId,
  };
}
