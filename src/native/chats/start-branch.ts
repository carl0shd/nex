import { existsSync } from "fs";
import { join } from "path";
import * as sessionRepo from "@native/db/repositories/session.repo";
import type { Project, Session, StartWorkStep } from "@native/db/types";
import {
  agentSettingsOf,
  agentState,
  agentWorking,
  holdTurnEnd,
  onAgentStopped,
} from "@native/agents/agent-runner";
import { dropPermissionsFor, requestPermission } from "@native/agents/permissions";
import { branchCandidates, branchPlan, refClash, type BranchName } from "@native/chats/branch-name";
import { branchable } from "@native/chats/branchable";
import {
  forgetMoveFailure,
  moveSession,
  onSessionMoved,
  pendingMoveSlugs,
  readMove,
  writePendingMove,
} from "@native/chats/branch-move";
import { nameBranchFromConversation } from "@native/chats/refine-title";
import { publishBranchProgress } from "@native/chats/session-events";
import { sessionPlace } from "@native/chats/session-place";
import { taskSlug } from "@native/environments/task-env-plan";
import { environmentsEnabled } from "@native/environments/service";
import { startTaskEnvironmentOnCreate, takenEnvSlugs } from "@native/environments/task-env";
import {
  branchRefs,
  deleteBranch,
  detectBaseBranch,
  fetchOrigin,
  listBranches,
  refExists,
  removeWorktree,
} from "@native/git/git";
import { prepareWorktree, startSetup } from "@native/git/start-work";
import { readPreferences } from "@native/main/preferences";
import { nexToolName } from "@native/nex-mcp/registry";

export class BranchError extends Error {}

export interface StartBranchInput {
  branch: string;
  base?: string;
  reason?: string;
  forced: boolean;
}

interface ResolvedBranch extends BranchName {
  base: string;
  startPoint: string;
}

const AUTOMATIC = new Set(["schedule", "interval"]);
const NO_CARD_MODES = new Set(["auto", "bypass"]);
const LISTED_BRANCHES = 20;
const CLASH = /cannot lock ref|already exists|exists; cannot create/i;
const STOPPED = "The user stopped this. Nothing changed.";

const branching = new Set<string>();

const firstLine = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).split("\n")[0].trim();

function environmentStarts(project: Project): boolean {
  return (
    Boolean(project.environment?.services.length) &&
    environmentsEnabled() &&
    readPreferences().envStartOnCreate !== false
  );
}

function guard(sessionId: string): { session: Session; project: Project } {
  const place = sessionPlace(sessionId);
  if (!place || place.session.archived)
    throw new BranchError("This conversation no longer exists.");
  const { session, codeProject } = place;
  const move = readMove(sessionId);
  const current = move?.branch ?? (session.kind === "worktree" ? session.branch : "");
  if (current) throw new BranchError(`This conversation already works on ${current}.`);
  if (!codeProject || !branchable(session, codeProject)) {
    throw new BranchError("This conversation has no git project, so it can't have a branch.");
  }
  if (branching.has(sessionId)) throw new BranchError("A branch is already being started.");
  return { session, project: codeProject };
}

function nameTaken(project: Project, name: BranchName, refs: ReadonlySet<string>): boolean {
  return (
    Boolean(sessionRepo.getByName(name.name, project.id)) ||
    existsSync(join(project.path, ".worktrees", name.name)) ||
    refClash(name.branch, refs) ||
    takenEnvSlugs().has(name.name) ||
    pendingMoveSlugs().includes(name.name)
  );
}

async function freeName(project: Project, requested: string, skip: ReadonlySet<string>) {
  const plan = branchPlan(requested, project.branchPrefix);
  if (!plan) throw new BranchError("Give the branch a name made of letters or numbers.");
  const refs = await branchRefs(project.path);
  for (const candidate of branchCandidates(plan)) {
    if (skip.has(candidate.branch)) continue;
    if (!nameTaken(project, candidate, refs)) return candidate;
  }
  throw new BranchError(`There is no free branch name like ${requested}.`);
}

async function resolveBranch(
  sessionId: string,
  project: Project,
  input: StartBranchInput,
): Promise<ResolvedBranch> {
  const asked = input.base?.trim().replace(/^origin\//, "") ?? "";
  const base = asked || project.baseBranch || (await detectBaseBranch(project.path));
  publishBranchProgress(sessionId, { step: "fetch", base });
  await fetchOrigin(project.path);
  const [local, remote] = await Promise.all([
    refExists(project.path, `refs/heads/${base}`),
    refExists(project.path, `refs/remotes/origin/${base}`),
  ]);
  if (!local && !remote) {
    const branches = (await listBranches(project.path)).slice(0, LISTED_BRANCHES).join(", ");
    throw new BranchError(`There is no branch ${base}. Branches: ${branches || "none"}.`);
  }
  const startPoint = remote && (project.pullBase || !local) ? `origin/${base}` : base;
  const name = await freeName(project, input.branch, new Set());
  return { ...name, base, startPoint };
}

async function askFirst(
  session: Session,
  project: Project,
  resolved: ResolvedBranch,
  input: StartBranchInput,
) {
  const automatic = session.runTrigger !== null && AUTOMATIC.has(session.runTrigger);
  if (!automatic && NO_CARD_MODES.has(agentSettingsOf(session.id).mode)) return;
  const reason = input.reason?.trim();
  publishBranchProgress(session.id, null);
  const answer = await requestPermission({
    sessionId: session.id,
    tool: nexToolName("start_branch"),
    input: {
      branch: resolved.branch,
      base: resolved.base,
      ...(reason && { reason }),
      ...(environmentStarts(project) && { environment: true }),
    },
    suggestions: [],
  });
  if (answer.behavior === "allow") return;
  const said = answer.message ? ` and said: ${answer.message}` : "";
  throw new BranchError(
    `The user declined the branch${said}. Keep going without changing the project.`,
  );
}

async function createBranchWorktree(
  session: Session,
  project: Project,
  resolved: ResolvedBranch,
  onStep: (step: StartWorkStep) => void,
): Promise<{ name: BranchName; worktreePath: string }> {
  const tried = new Set<string>();
  let name: BranchName = resolved;
  const refs = await branchRefs(project.path);
  if (nameTaken(project, name, refs)) name = await freeName(project, resolved.branch, tried);
  for (;;) {
    tried.add(name.branch);
    try {
      const worktreePath = await prepareWorktree({
        project,
        branch: name.branch,
        name: name.name,
        startPoint: resolved.startPoint,
        notesPath: session.notesPath,
        onStep,
      });
      return { name, worktreePath };
    } catch (error) {
      if (!CLASH.test(firstLine(error)) || tried.size > 5) throw error;
      name = await freeName(project, resolved.branch, tried);
    }
  }
}

function stillWanted(sessionId: string, forced: boolean, stopped: boolean): string | null {
  const session = sessionRepo.getById(sessionId);
  if (!session || session.archived || session.kind !== "chat") {
    return "This conversation was closed. Nothing changed.";
  }
  if (forced) return agentState(sessionId) === "running" ? "Wait for Claude to finish." : null;
  return agentWorking(sessionId) && !stopped ? null : STOPPED;
}

function refuseUnlessWanted(sessionId: string, stopped: boolean): void {
  const refused = stillWanted(sessionId, false, stopped);
  if (refused) throw new BranchError(refused);
}

function successText(resolved: ResolvedBranch, worktreePath: string, project: Project): string {
  const environment = environmentStarts(project) ? "; its environment starts when you move" : "";
  return `Created ${resolved.branch} from ${resolved.base} in ${worktreePath}${environment}. Nex moves this conversation there when this turn ends and then asks you to continue. End your turn now with one line saying what you'll do next. Don't call other tools: the main checkout stays read-only.`;
}

export async function startBranch(sessionId: string, input: StartBranchInput): Promise<string> {
  const { session, project } = guard(sessionId);
  branching.add(sessionId);
  let stopped = false;
  const stopWatch = onAgentStopped((id) => {
    if (id !== sessionId) return;
    stopped = true;
    dropPermissionsFor(sessionId, nexToolName("start_branch"));
  });
  const onStep = (step: StartWorkStep) => publishBranchProgress(sessionId, step);
  let created: { name: BranchName; worktreePath: string } | null = null;
  try {
    let resolved: ResolvedBranch;
    try {
      resolved = await resolveBranch(sessionId, project, input);
    } catch (error) {
      if (error instanceof BranchError) throw error;
      throw new BranchError(`Couldn't start the branch: ${firstLine(error)}. Nothing changed.`);
    }
    if (!input.forced) {
      refuseUnlessWanted(sessionId, stopped);
      try {
        await askFirst(session, project, resolved, input);
      } catch (error) {
        refuseUnlessWanted(sessionId, stopped);
        throw error;
      }
      refuseUnlessWanted(sessionId, stopped);
    }
    try {
      created = await createBranchWorktree(session, project, resolved, onStep);
    } catch (error) {
      throw new BranchError(`Couldn't start the branch: ${firstLine(error)}. Nothing changed.`);
    }
    const final = { ...resolved, ...created.name };
    const { worktreePath } = created;
    const refused = stillWanted(sessionId, input.forced, stopped);
    if (refused) throw new BranchError(refused);
    writePendingMove(sessionId, {
      branch: final.branch,
      base: final.base,
      name: final.name,
      worktreePath,
      envSlug: taskSlug(final.name, new Set([...takenEnvSlugs(), ...pendingMoveSlugs()])),
      forced: input.forced,
    });
    created = null;
    publishBranchProgress(sessionId, { step: "moving" });
    if (input.forced) {
      await moveSession(sessionId, { continue: false });
      return `Moved to ${final.branch} from ${final.base}.`;
    }
    const held = holdTurnEnd(sessionId, (clean) => {
      void moveSession(sessionId, { continue: clean }).catch((error: unknown) =>
        console.warn(`Couldn't move ${sessionId} to ${final.branch}:`, error),
      );
    });
    if (!held) console.warn(`${sessionId} stopped before its move; the next message moves it.`);
    return successText(final, worktreePath, project);
  } catch (error) {
    if (created) {
      await removeWorktree(project.path, created.worktreePath).catch(() => {});
      await deleteBranch(project.path, created.name.branch).catch(() => {});
    }
    publishBranchProgress(sessionId, null);
    throw error;
  } finally {
    stopWatch();
    branching.delete(sessionId);
  }
}

export async function forceBranch(sessionId: string): Promise<Session> {
  if (agentState(sessionId) === "running") throw new BranchError("Wait for Claude to finish.");
  const session = sessionRepo.getById(sessionId);
  if (!session) throw new BranchError("This conversation no longer exists.");
  if (readMove(sessionId)?.stage === "pending" && session.kind === "chat") {
    forgetMoveFailure(sessionId);
    publishBranchProgress(sessionId, { step: "moving" });
    await moveSession(sessionId, { continue: false });
  } else {
    guard(sessionId);
    publishBranchProgress(sessionId, { step: "naming" });
    const branch = await nameBranchFromConversation(session).catch(() => "new-branch");
    await startBranch(sessionId, { branch, forced: true });
  }
  const moved = sessionRepo.getById(sessionId);
  if (!moved) throw new BranchError("This conversation no longer exists.");
  return moved;
}

export function initBranchSetup(): void {
  onSessionMoved((sessionId, { startup }) => {
    const place = sessionPlace(sessionId);
    if (!place?.codeProject) return;
    if (place.codeProject.setup) startSetup(place.session, place.codeProject.setup);
    if (!startup) startTaskEnvironmentOnCreate(sessionId);
  });
}
