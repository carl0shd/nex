import { existsSync } from "fs";
import { dirname } from "path";
import { getDb } from "@native/db/database";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as settingsRepo from "@native/db/repositories/settings.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { SessionMove } from "@native/db/types";
import { isSwapping, sendToAgent, setSendGate, swapAgent } from "@native/agents/agent-runner";
import { copyClaudeSessions, transcriptAt, transcriptPath } from "@native/agents/transcript";
import {
  isBranchMove,
  moveAnnouncement,
  moveTail,
  type BranchMove,
} from "@native/chats/branch-move-plan";
import {
  publishBranchProgress,
  publishSession,
  publishSessionMoved,
} from "@native/chats/session-events";
import { deleteBranch, removeWorktree } from "@native/git/git";

const KEY_PREFIX = "branch-move:";
const moveKey = (sessionId: string) => `${KEY_PREFIX}${sessionId}`;

export type MovedListener = (sessionId: string, options: { startup: boolean }) => void;

const movedListeners = new Set<MovedListener>();
const moving = new Map<string, Promise<void>>();
const failed = new Set<string>();

export function onSessionMoved(listener: MovedListener): () => void {
  movedListeners.add(listener);
  return () => movedListeners.delete(listener);
}

export function readMove(sessionId: string): BranchMove | null {
  const value = settingsRepo.get<unknown>(moveKey(sessionId), null);
  return isBranchMove(value) ? value : null;
}

export function writePendingMove(sessionId: string, move: Omit<BranchMove, "stage">): void {
  settingsRepo.set(moveKey(sessionId), { ...move, stage: "pending" } satisfies BranchMove);
}

function allMoves(): { sessionId: string; move: BranchMove }[] {
  return settingsRepo
    .getByPrefix<unknown>(KEY_PREFIX)
    .flatMap(({ key, value }) =>
      isBranchMove(value) ? [{ sessionId: key.slice(KEY_PREFIX.length), move: value }] : [],
    );
}

export const pendingMoveSlugs = (): string[] => allMoves().map(({ move }) => move.envSlug);

export function sessionMoves(): SessionMove[] {
  return allMoves()
    .filter(({ move }) => move.stage === "announce")
    .map(({ sessionId, move }) => ({ sessionId, branch: move.branch, base: move.base }));
}

export const moveFailedBefore = (sessionId: string) => failed.has(sessionId);
export const forgetMoveFailure = (sessionId: string) => failed.delete(sessionId);

function agentTerminalOf(sessionId: string) {
  return terminalRepo.getBySession(sessionId).find((terminal) => terminal.type === "agent") ?? null;
}

function applyMove(sessionId: string, startup = false): void {
  const move = readMove(sessionId);
  if (move?.stage !== "pending") return;
  const session = sessionRepo.getById(sessionId);
  if (!session || session.kind !== "chat" || !existsSync(move.worktreePath)) {
    settingsRepo.remove(moveKey(sessionId));
    throw new Error("The branch's worktree is gone, so the conversation stays where it is");
  }
  const terminal = agentTerminalOf(sessionId);
  if (terminal && transcriptPath(terminal.id)) {
    copyClaudeSessions(terminal.id, move.worktreePath);
    if (!transcriptAt(terminal.id, move.worktreePath)) {
      throw new Error("Couldn't copy the conversation into the branch's worktree");
    }
  }
  getDb().transaction(() => {
    for (const item of terminalRepo.getBySession(sessionId)) {
      terminalRepo.setCwd(item.id, move.worktreePath);
    }
    sessionRepo.convertToWorktree(sessionId, {
      name: move.name,
      branch: move.branch,
      baseBranch: move.base,
      worktreePath: move.worktreePath,
      symlinks: [".claude"],
      envSlug: move.envSlug,
    });
    settingsRepo.set(moveKey(sessionId), { ...move, stage: "announce" } satisfies BranchMove);
  })();
  for (const listener of movedListeners) {
    try {
      listener(sessionId, { startup });
    } catch (error) {
      console.warn("A moved-session listener failed:", error);
    }
  }
  publishSession(sessionId);
  publishSessionMoved({ sessionId, branch: move.branch, base: move.base });
  publishBranchProgress(sessionId, null);
}

export function takeMoveAnnouncement(sessionId: string, clean: boolean): string | null {
  const move = readMove(sessionId);
  if (move?.stage !== "announce") return null;
  const session = sessionRepo.getById(sessionId);
  const project = session ? projectRepo.getById(session.projectId) : null;
  settingsRepo.remove(moveKey(sessionId));
  if (!project) return null;
  return moveAnnouncement(move, project, moveTail(move, clean));
}

export function moveSession(sessionId: string, options: { continue: boolean }): Promise<void> {
  const running = moving.get(sessionId);
  if (running) return running;
  const announce = () => {
    const announcement = takeMoveAnnouncement(sessionId, true);
    if (announcement) sendToAgent(sessionId, announcement);
  };
  const promise = swapAgent(
    sessionId,
    () => applyMove(sessionId),
    options.continue ? announce : undefined,
  )
    .then(() => {
      failed.delete(sessionId);
    })
    .catch((error: unknown) => {
      failed.add(sessionId);
      publishBranchProgress(sessionId, null);
      throw error;
    })
    .finally(() => moving.delete(sessionId));
  moving.set(sessionId, promise);
  return promise;
}

export async function dropPendingMove(sessionId: string): Promise<void> {
  const move = readMove(sessionId);
  if (!move) return;
  settingsRepo.remove(moveKey(sessionId));
  failed.delete(sessionId);
  const session = sessionRepo.getById(sessionId);
  if (move.stage !== "pending" || (session && session.kind !== "chat")) return;
  const project = session ? projectRepo.getById(session.projectId) : null;
  const repo = project?.path ?? dirname(dirname(move.worktreePath));
  await removeWorktree(repo, move.worktreePath).catch(() => {});
  await deleteBranch(repo, move.branch).catch(() => {});
}

export function reconcileMoves(): void {
  for (const { sessionId, move } of allMoves()) {
    if (move.stage !== "pending") continue;
    const session = sessionRepo.getById(sessionId);
    if (!session || session.archived || session.kind !== "chat") {
      void dropPendingMove(sessionId);
      continue;
    }
    try {
      applyMove(sessionId, true);
    } catch (error) {
      if (readMove(sessionId)) failed.add(sessionId);
      console.warn(`The move of ${sessionId} to ${move.branch} didn't finish:`, error);
    }
  }
}

export function initBranchMoves(): void {
  setSendGate({
    before(sessionId) {
      if (isSwapping(sessionId) || failed.has(sessionId)) return;
      if (readMove(sessionId)?.stage !== "pending") return;
      void moveSession(sessionId, { continue: false }).catch((error: unknown) =>
        console.warn(`Couldn't move ${sessionId} to its branch:`, error),
      );
    },
    prefix: (sessionId) => takeMoveAnnouncement(sessionId, false),
  });
  reconcileMoves();
}
