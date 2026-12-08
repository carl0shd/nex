import { spawn } from "child_process";
import { mkdirSync } from "fs";
import * as agentAccountRepo from "@native/db/repositories/agent-account.repo";
import * as agentRepo from "@native/db/repositories/agent.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { Session } from "@native/db/types";
import { readTranscript } from "@native/agents/transcript";
import {
  FALLBACK_SLUG,
  conversationDigest,
  parseBranchOutput,
  parseRefineOutput,
  ruleSlug,
} from "@native/chats/refine-title-parse";
import { publishSession } from "@native/chats/session-events";
import { getNexDir } from "@native/paths";

const TIMEOUT_MS = 30_000;
const MAX_OUTPUT = 1024 * 1024;
const FALLBACK_BRANCH = "new-branch";

const TITLE_PROMPT =
  'You name conversations. Given the user message, return JSON {"title": short sentence-case title in the language of the message, max 6 words}. Output only the JSON.';

const BRANCH_PROMPT =
  'You name git branches. Given a conversation between a user and Claude, return JSON {"branch": git branch slug in English for the code change it is about, lowercase kebab-case, 2-5 words, no prefix}. Output only the JSON.';

const haikuArgs = (systemPrompt: string) => [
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
  systemPrompt,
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

export function askHaiku(
  command: string,
  env: NodeJS.ProcessEnv,
  message: string,
  systemPrompt: string,
): Promise<string> {
  const cwd = getNexDir();
  mkdirSync(cwd, { recursive: true });
  return new Promise((resolve, reject) => {
    const child = spawn(command, haikuArgs(systemPrompt), { cwd, env });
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

export async function refineSessionTitle(sessionId: string, message: string): Promise<void> {
  const started = sessionRepo.getById(sessionId);
  if (!started || !message.trim()) return;
  try {
    const claude = claudeFor(started);
    if (!claude) return;
    const proposal = parseRefineOutput(
      await askHaiku(claude.command, claude.env, message, TITLE_PROMPT),
    );
    const current = sessionRepo.getById(sessionId);
    if (!proposal?.title || !current || current.archived) return;
    if (current.title === started.title) sessionRepo.update(sessionId, { title: proposal.title });
  } catch {
    return;
  } finally {
    publishSession(sessionId);
  }
}

function fallbackBranch(session: Session): string {
  const slug = session.title ? ruleSlug(session.title) : FALLBACK_SLUG;
  return slug === FALLBACK_SLUG ? FALLBACK_BRANCH : slug;
}

export async function nameBranchFromConversation(session: Session): Promise<string> {
  const claude = claudeFor(session);
  const terminal = terminalRepo.getBySession(session.id).find((item) => item.type === "agent");
  const entries = terminal ? readTranscript(terminal.id, null).entries : [];
  const digest = conversationDigest(session.title, entries);
  if (!claude || !digest) return fallbackBranch(session);
  try {
    const answer = parseBranchOutput(
      await askHaiku(claude.command, claude.env, digest, BRANCH_PROMPT),
    );
    return answer ?? fallbackBranch(session);
  } catch {
    return fallbackBranch(session);
  }
}
