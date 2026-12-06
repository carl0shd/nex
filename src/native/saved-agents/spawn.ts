import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import type { SpawnContribution, SpawnSource } from "@native/agents/spawn-plan";
import { connectorDenyRules } from "@native/saved-agents/connector-limit";
import { connectorsTurnedOff } from "@native/saved-agents/run";

export const savedAgentSpawn: SpawnSource = ({ session }) => {
  const agent = session.savedAgentId ? savedAgentRepo.getById(session.savedAgentId) : null;
  if (!agent) return null;
  const contribution: SpawnContribution = {};
  const instructions = agent.instructions.trim();
  if (instructions) {
    contribution.note = `You are the agent "${agent.name}". Your instructions:\n\n${instructions}`;
  }
  const deny = agent.mcpServers === null ? [] : connectorDenyRules(connectorsTurnedOff(session.id));
  if (deny.length > 0) contribution.settings = { permissions: { deny } };
  return contribution.note || contribution.settings ? contribution : null;
};
