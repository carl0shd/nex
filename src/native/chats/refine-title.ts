import { spawn } from "child_process";
import { mkdirSync } from "fs";
import * as agentAccountRepo from "@native/db/repositories/agent-account.repo";
import * as agentRepo from "@native/db/repositories/agent.repo";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import type { Session, UpdateSessionInput } from "@native/db/types";
import { parseRefineOutput, refinedBranch } from "@native/chats/refine-title-parse";
import { publishSession } from "@native/chats/session-events";
import { isBranchPushed, refExists, renameBranch } from "@native/git/git";
import { getNexDir } from "@native/paths";

const TIMEOUT_MS = 30_000;
const MAX_OUTPUT = 1024 * 1024;

const SYSTEM_PROMPT =
  'You name coding tasks. Given the user message, return JSON {"title": short sentence-case title in the language of the message, max 6 words, "branch": git branch slug in English, lowercase kebab-case, 2-5 words, no prefix}. Output only the JSON.';

const HAIKU_ARGS = [
  "-p",
  "--model",
  "haiku",
  "--output-format",
  "json",
  "--tools",
  "",
  "--no-session-persistence",
  "--setting-sources",
  "",
  "--strict-mcp-config",
  "--disable-slash-commands",
  "--system-prompt",
  SYSTEM_PROMPT,
];

function claudeFor(session: Session) {
  const agent = session.agentId ? agentRepo.getById(session.agentId) : null;
  if (!agent?.slug.startsWith("claude")) return null;
  const account = session.accountId ? agentAccountRepo.getById(session.accountId) : null;
  const ownConfig = Boolean(
    account && agent.configEnvVar && account.configDir !== agent.defaultConfigDir,
  );
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (account && ownConfig) env[agent.configEnvVar] = account.configDir;
  return { command: agent.command, env };
}

function askHaiku(command: string, env: NodeJS.ProcessEnv, message: string): Promise<string> {
  const cwd = getNexDir();
  mkdirSync(cwd, { recursive: true });
  return new Promise((resolve, reject) => {
    const child = spawn(command, HAIKU_ARGS, { cwd, env });
    let stdout = "";
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > MAX_OUTPUT) child.kill();
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(`claude exited with ${code}`));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(message);
  });
}

async function branchRename(session: Session, proposed: string): Promise<string | null> {
  const project = projectRepo.getById(session.projectId);
  if (!project || session.kind !== "worktree" || !session.branch) return null;
  const next = refinedBranch(proposed, project.branchPrefix);
  if (!next || next === session.branch) return null;
  const [pushed, taken, takenOnOrigin] = await Promise.all([
    isBranchPushed(project.path, session.branch),
    refExists(project.path, `refs/heads/${next}`),
    refExists(project.path, `refs/remotes/origin/${next}`),
  ]);
  if (pushed || taken || takenOnOrigin) return null;
  await renameBranch(project.path, session.branch, next);
  return next;
}

export async function refineSessionTitle(
  sessionId: string,
  message: string,
  options: { branch: boolean },
): Promise<void> {
  const started = sessionRepo.getById(sessionId);
  if (!started || !message.trim()) return;
  try {
    const claude = claudeFor(started);
    if (!claude) return;
    const proposal = parseRefineOutput(await askHaiku(claude.command, claude.env, message));
    const current = sessionRepo.getById(sessionId);
    if (!proposal || !current || current.archived) return;
    const patch: UpdateSessionInput = {};
    if (proposal.title && current.title === started.title) patch.title = proposal.title;
    if (options.branch && proposal.branch && current.branch === started.branch) {
      const branch = await branchRename(current, proposal.branch).catch(() => null);
      if (branch) patch.branch = branch;
    }
    if (patch.title !== undefined || patch.branch !== undefined)
      sessionRepo.update(sessionId, patch);
  } catch {
    return;
  } finally {
    publishSession(sessionId);
  }
}
