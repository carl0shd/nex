import type { SavedAgent } from "@native/db/types";

type Ordered = Pick<SavedAgent, "id" | "workspaceId" | "sortOrder">;

export type AgentMove = -1 | 1;

export function workspaceOrder(agents: readonly Ordered[], workspaceId: string): string[] {
  return agents
    .filter((agent) => agent.workspaceId === workspaceId)
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    .map((agent) => agent.id);
}

export function movedOrder(
  agents: readonly Ordered[],
  id: string,
  move: AgentMove,
): { workspaceId: string; ids: string[] } | null {
  const agent = agents.find((item) => item.id === id);
  if (!agent) return null;
  const ids = workspaceOrder(agents, agent.workspaceId);
  const from = ids.indexOf(id);
  const to = from + move;
  if (to < 0 || to >= ids.length) return null;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  return { workspaceId: agent.workspaceId, ids };
}
