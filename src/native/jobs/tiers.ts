import { isWindowLive, liveSessionIds, sessionTier } from "@native/agents/attention";
import * as sessionRepo from "@native/db/repositories/session.repo";
import type { JobTier } from "@native/jobs/job-plan";

const worktrees = new Map<string, string>();

function worktreeOf(sessionId: string): string | null {
  const known = worktrees.get(sessionId);
  if (known !== undefined) return known;
  const path = sessionRepo.getById(sessionId)?.worktreePath;
  if (path) worktrees.set(sessionId, path);
  return path ?? null;
}

export const windowTier = (): JobTier => (isWindowLive() ? "background" : "hidden");

export function worktreeTier(worktreePath: string): JobTier {
  if (!isWindowLive()) return "hidden";
  let tier: JobTier = "background";
  for (const sessionId of liveSessionIds()) {
    if (worktreeOf(sessionId) !== worktreePath) continue;
    if (sessionTier(sessionId) === "focused") return "focused";
    tier = "visible";
  }
  return tier;
}

// The renderer asks as a card turns live, often before its attention report reaches main.
export function viewedWorktreeTier(worktreePath: string): JobTier {
  return worktreeTier(worktreePath) === "focused" ? "focused" : "visible";
}
