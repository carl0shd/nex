import { existsSync, readFileSync, writeFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";

type McpServers = Record<string, unknown>;

const SHARED_FILE = "nex-shared-mcp.json";

function readServers(file: string): McpServers {
  try {
    const servers = (JSON.parse(readFileSync(file, "utf8")) as { mcpServers?: unknown }).mcpServers;
    return servers && typeof servers === "object" ? (servers as McpServers) : {};
  } catch {
    return {};
  }
}

export function missingServers(home: McpServers, account: McpServers): McpServers | null {
  const missing = Object.entries(home).filter(([name]) => !(name in account));
  return missing.length > 0 ? Object.fromEntries(missing) : null;
}

// Claude Code keeps user-scoped MCP servers in ~/.claude.json, which an account's own
// CLAUDE_CONFIG_DIR doesn't read, so they're handed over with --mcp-config.
export function sharedMcpArgs(configDir: string): string[] {
  const homeConfig = join(homedir(), ".claude.json");
  if (!existsSync(homeConfig)) return [];
  const missing = missingServers(
    readServers(homeConfig),
    readServers(join(configDir, ".claude.json")),
  );
  if (!missing) return [];
  const file = join(configDir, SHARED_FILE);
  try {
    writeFileSync(file, JSON.stringify({ mcpServers: missing }, null, 2), { mode: 0o600 });
  } catch {
    return [];
  }
  return ["--mcp-config", file];
}
