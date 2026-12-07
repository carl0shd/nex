import type { Project, Session, Workspace } from "@native/db/types";
import { awaitsUser } from "@native/saved-agents/quiet-runs";
import type { MobileDevice } from "./devices-model";

export type PushKind = "needsYou" | "question" | "done" | "attention";

export interface PushPayload {
  title: string;
  body: string;
  sessionId: string;
}

type PushSession = Pick<Session, "id" | "title" | "name">;

export type RunSession = Pick<
  Session,
  "id" | "projectId" | "runTrigger" | "runResult" | "runSeen" | "archived"
>;

const TITLE_MAX = 80;
const AGENT_NAME_MAX = 40;
const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const COMMAND_TOOLS = new Set(["Bash", "BashOutput", "KillShell"]);
const WEB_TOOLS = new Set(["WebFetch", "WebSearch"]);

function oneLine(value: string, max: number): string {
  const line = value.trim().split("\n")[0]?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function asks(tool: string | undefined): string {
  if (!tool) return "wants your go-ahead";
  if (COMMAND_TOOLS.has(tool)) return "wants to run a command";
  if (EDIT_TOOLS.has(tool)) return "wants to edit a file";
  if (WEB_TOOLS.has(tool)) return "wants to look something up online";
  if (tool === "ExitPlanMode") return "has a plan ready";
  return "wants your go-ahead";
}

export function pushPayload(
  kind: PushKind,
  session: PushSession,
  detail: { tool?: string; agentName?: string | null } = {},
): PushPayload {
  const title = oneLine(session.title || session.name, TITLE_MAX) || "Nex";
  const agent = detail.agentName ? oneLine(detail.agentName, AGENT_NAME_MAX) : "";
  const body = {
    needsYou: `Needs you · ${asks(detail.tool)}`,
    question: "Has a question for you",
    done: "Finished",
    attention: agent ? `${agent} found something` : "Found something",
  }[kind];
  return { title, body, sessionId: session.id };
}

export const pushKindFor = (tool: string): PushKind =>
  tool === "AskUserQuestion" ? "question" : "needsYou";

export function newlyNeedingYou(prev: ReadonlySet<string>, next: ReadonlySet<string>): Set<string> {
  return new Set([...next].filter((id) => !prev.has(id)));
}

export function hiddenProjectIds(
  projects: readonly Pick<Project, "id" | "workspaceId">[],
  workspaces: readonly Pick<Workspace, "id" | "archived">[],
): Set<string> {
  const hidden = new Set(workspaces.filter((item) => item.archived).map((item) => item.id));
  return new Set(
    projects.filter((project) => hidden.has(project.workspaceId)).map((project) => project.id),
  );
}

export function newAttentionRuns<T extends RunSession>(
  prevSessions: readonly RunSession[],
  nextSessions: readonly T[],
  hiddenProjects: ReadonlySet<string>,
): T[] {
  const before = new Map(prevSessions.map((session) => [session.id, session]));
  return nextSessions.filter((session) => {
    if (!awaitsUser(session) || hiddenProjects.has(session.projectId)) return false;
    const prev = before.get(session.id);
    return !prev || !awaitsUser({ ...prev, archived: false });
  });
}

export function shouldPush(
  device: Pick<MobileDevice, "id" | "push">,
  { visibleDeviceIds }: { visibleDeviceIds: ReadonlySet<string> },
): boolean {
  return Boolean(device.push) && !visibleDeviceIds.has(device.id);
}

export const PUSH_HOSTS = [
  "push.apple.com",
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
] as const;

export function isPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.some((known) => host === known || host.endsWith(`.${known}`));
}
