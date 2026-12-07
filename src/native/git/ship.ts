import { execFile } from "child_process";
import * as sessionRepo from "@native/db/repositories/session.repo";
import type { Session } from "@native/db/types";
import { whichBinary } from "@native/which";
import { gitSilent, isBranchPushed } from "./git";
import {
  aheadArgs,
  isSafeRef,
  parseCount,
  pushArgs,
  pullRequestArgs,
  pullRequestFailure,
  pullRequestUrl,
  pushFailure,
  unpushedRefs,
  type PullRequestResult,
  type PushResult,
  type UnpushedCount,
} from "./ship-args";

const PUSH_TIMEOUT_MS = 60_000;
const PUSH_TIMED_OUT = "The push took too long. Try again from your Mac.";
const PR_TIMEOUT_MS = 60_000;
const PR_TIMED_OUT = "GitHub took too long to answer. Try again from your Mac.";
const NO_GH = "Install the GitHub CLI on your Mac to open pull requests";

function shippable(sessionId: string): (Session & { branch: string }) | null {
  const session = sessionRepo.getById(sessionId);
  if (!session || session.kind === "chat" || !session.worktreePath) return null;
  return isSafeRef(session.branch) ? session : null;
}

export async function unpushedCount(sessionId: string): Promise<UnpushedCount> {
  const session = shippable(sessionId);
  if (!session) return { commits: 0, onOrigin: false };
  const { worktreePath, branch, baseBranch } = session;
  const onOrigin = await isBranchPushed(worktreePath, branch);
  for (const ref of unpushedRefs(branch, baseBranch)) {
    const commits = parseCount(await gitSilent(worktreePath, aheadArgs(ref)));
    if (commits !== null) return { commits, onOrigin };
  }
  return { commits: 0, onOrigin };
}

export function pushTask(sessionId: string): Promise<PushResult> {
  const session = shippable(sessionId);
  if (!session) return Promise.resolve({ ok: false, message: "This task has no branch to push" });
  return new Promise((resolve) => {
    execFile(
      "git",
      pushArgs(session.branch),
      {
        cwd: session.worktreePath,
        timeout: PUSH_TIMEOUT_MS,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
      },
      (error, _stdout, stderr) => {
        if (!error) return resolve({ ok: true });
        if (error.killed) return resolve({ ok: false, message: PUSH_TIMED_OUT });
        resolve({ ok: false, message: pushFailure(stderr || error.message) });
      },
    );
  });
}

function runGh(gh: string, args: string[], cwd: string): Promise<PullRequestResult> {
  return new Promise((resolve) => {
    execFile(
      gh,
      args,
      {
        cwd,
        timeout: PR_TIMEOUT_MS,
        env: { ...process.env, GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" },
      },
      (error, stdout, stderr) => {
        const url = pullRequestUrl(stdout) ?? pullRequestUrl(stderr);
        if (!error && url) return resolve({ ok: true, url, existed: false });
        if (error?.killed) return resolve({ ok: false, message: PR_TIMED_OUT });
        if (url && /already exists/i.test(stderr)) return resolve({ ok: true, url, existed: true });
        resolve({ ok: false, message: pullRequestFailure(stderr || error?.message || "") });
      },
    );
  });
}

export async function createPullRequest(sessionId: string): Promise<PullRequestResult> {
  const session = shippable(sessionId);
  if (!session)
    return { ok: false, message: "This task has no branch to open a pull request from" };
  const gh = whichBinary("gh");
  if (!gh) return { ok: false, message: NO_GH };
  const { commits, onOrigin } = await unpushedCount(sessionId);
  if (!onOrigin || commits > 0) {
    const pushed = await pushTask(sessionId);
    if (!pushed.ok) return pushed;
  }
  return runGh(gh, pullRequestArgs(session.branch, session.baseBranch), session.worktreePath);
}
