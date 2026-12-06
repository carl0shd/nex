interface ServerState {
  name: string;
  status: string;
}

export function serversToTurnOff(
  servers: readonly ServerState[],
  allowed: readonly string[],
): string[] {
  const keep = new Set(allowed.map((name) => name.toLowerCase()));
  return servers
    .filter((server) => !keep.has(server.name.toLowerCase()) && server.status !== "disabled")
    .map((server) => server.name);
}

const toolPrefix = (server: string) => `mcp__${server.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

export function connectorDenyRules(servers: readonly string[]): string[] {
  return [...new Set(servers.map(toolPrefix))].toSorted();
}
