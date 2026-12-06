import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import type { SpawnSource } from "@native/agents/spawn-plan";

export const savedAgentSpawn: SpawnSource = ({ session }) => {
  const agent = session.savedAgentId ? savedAgentRepo.getById(session.savedAgentId) : null;
  const instructions = agent?.instructions.trim();
  if (!agent || !instructions) return null;
  return { note: `You are the agent "${agent.name}". Your instructions:\n\n${instructions}` };
};
