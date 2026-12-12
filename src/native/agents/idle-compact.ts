import { readFileSync } from "fs";
import { join } from "path";

// Claude Code compacts an idle interactive session at 90% of the 1 h prompt cache TTL, but never
// one started with --print, so Nex does it for its own processes with the same rule.
export const IDLE_COMPACT_MS = 54 * 60_000;
export const IDLE_COMPACT_MIN_TOKENS = 200_000;
export const IDLE_COMPACT_WATCHDOG_MS = 10 * 60_000;
const CACHE_TTL_MS = 60 * 60_000;

interface Usage {
  type?: string;
  input_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  iterations?: Usage[];
}

export function contextTokensOf(message: Record<string, unknown>): number | null {
  if (message.type !== "assistant" || message.parent_tool_use_id) return null;
  const total = (message.message as { usage?: Usage } | undefined)?.usage;
  const lastCall = total?.iterations?.findLast((iteration) => iteration.type === "message");
  const usage = lastCall ?? total;
  if (!usage) return null;
  return (
    (usage.input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0)
  );
}

export interface IdleCompactCheck {
  waitedMs: number;
  idle: boolean;
  swapping: boolean;
  waitingMessages: boolean;
  contextTokens: number;
  enabled: boolean;
}

export const shouldCompactIdle = (check: IdleCompactCheck) =>
  check.enabled &&
  check.waitedMs < CACHE_TTL_MS &&
  check.idle &&
  !check.swapping &&
  !check.waitingMessages &&
  check.contextTokens >= IDLE_COMPACT_MIN_TOKENS;

export function idleCompactionAllowed(settings: unknown): boolean {
  if (!settings || typeof settings !== "object") return true;
  const { idleCompaction, autoCompactEnabled } = settings as Record<string, unknown>;
  return idleCompaction !== false && autoCompactEnabled !== false;
}

export function idleCompactionOn(configDir: string): boolean {
  try {
    return idleCompactionAllowed(
      JSON.parse(readFileSync(join(configDir, "settings.json"), "utf8")),
    );
  } catch {
    return true;
  }
}
