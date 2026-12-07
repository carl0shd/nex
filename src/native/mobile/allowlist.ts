import { IPC, type IPCChannel } from "@native/ipc/channels";
import { isKnownMode } from "@native/agents/cli-modes";
import { isSafeRef } from "@native/git/ship-args";
import { PHONE_UNAVAILABLE, type MobileMethod, type PhoneMethod } from "./bridge-methods";
import { isPushEndpoint } from "./push-plan";

export type Guard =
  | "none"
  | "session"
  | "terminal"
  | "project"
  | "agent"
  | "worktreePath"
  | "projectPath"
  | "settingKey"
  | "sessionUpdate"
  | "agentMessage"
  | "permissionAnswer"
  | "fileVersions"
  | "chatStart"
  | "knownPath"
  | "quickCommand"
  | "envRestart"
  | "sessionClose"
  | "workStart"
  | "savedAgentRun"
  | "pushSubscription";

const REJECT = Symbol("reject");
type Rule = (value: unknown) => unknown;

export interface MethodSpec {
  channel: IPCChannel;
  stop?: IPCChannel;
  guard: Guard;
  arity: number;
  rest?: readonly Rule[];
}

export interface GuardContext {
  sessionIds: ReadonlySet<string>;
  terminalIds: ReadonlySet<string>;
  projectIds: ReadonlySet<string>;
  worktreePaths: ReadonlySet<string>;
  projectPaths: ReadonlySet<string>;
  workspaceIds: ReadonlySet<string>;
  agentIds: ReadonlySet<string>;
  accountIds: ReadonlySet<string>;
  savedAgentIds: ReadonlySet<string>;
  permissionTools: ReadonlyMap<string, string>;
  quickCommands: ReadonlyMap<string, readonly string[]>;
  envServices: ReadonlyMap<string, readonly string[]>;
}

const MAX_NAME = 200;
const MAX_MESSAGE = 100_000;
const MAX_NOTES = 1_000_000;
const MAX_SETTING = 100;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text =
  (max: number): Rule =>
  (value) =>
    typeof value === "string" && value.length <= max ? value : REJECT;

const flag: Rule = (value) => (typeof value === "boolean" ? value : REJECT);

const oneOf =
  (...values: readonly string[]): Rule =>
  (value) =>
    typeof value === "string" && values.includes(value) ? value : REJECT;

const SETTING_VALUE = /^[A-Za-z0-9][\w.:[\]-]*$/;
const settingValue = (value: unknown) =>
  typeof value === "string" && value.length <= MAX_SETTING && SETTING_VALUE.test(value);

const agentSettings: Rule = (value) => {
  if (!isRecord(value)) return REJECT;
  const { model, effort, mode } = value;
  if (!settingValue(model) || !settingValue(effort)) return REJECT;
  if (typeof mode !== "string" || !isKnownMode(mode)) return REJECT;
  return { model, effort, mode };
};

const diffOptions: Rule = (value) => {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) return REJECT;
  const options: Record<string, unknown> = {};
  if (value.baseBranch !== undefined && value.baseBranch !== "") {
    if (typeof value.baseBranch !== "string" || !isSafeRef(value.baseBranch)) return REJECT;
    options.baseBranch = value.baseBranch;
  }
  if (typeof value.ignoreWhitespace === "boolean") {
    options.ignoreWhitespace = value.ignoreWhitespace;
  }
  return options;
};

const transcriptCursor: Rule = (value) => {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) return REJECT;
  const { path, offset } = value;
  if (typeof path !== "string" || !Number.isSafeInteger(offset) || (offset as number) < 0) {
    return REJECT;
  }
  return { path, offset };
};

const refineOptions: Rule = (value) =>
  isRecord(value) && typeof value.branch === "boolean" ? { branch: value.branch } : REJECT;

const call = (
  channel: IPCChannel,
  guard: Guard = "none",
  rest: readonly Rule[] = [],
): MethodSpec => ({
  channel,
  guard,
  arity: (guard === "none" ? 0 : 1) + rest.length,
  ...(rest.length > 0 && { rest }),
});

const fixed = (channel: IPCChannel, guard: Guard, arity: number): MethodSpec => ({
  channel,
  guard,
  arity,
});

const watch = (channel: IPCChannel, stop: IPCChannel, guard: Guard): MethodSpec => ({
  channel,
  stop,
  guard,
  arity: 1,
});

export const MOBILE_METHODS: Readonly<Record<MobileMethod, MethodSpec>> = {
  getWorkspaces: call(IPC.WORKSPACE_GET_ALL),
  getPersonalWorkspace: call(IPC.WORKSPACE_GET_PERSONAL),
  ensurePersonalWorkspace: call(IPC.WORKSPACE_ENSURE_PERSONAL),
  getProjects: call(IPC.PROJECT_GET_ALL),
  getSessions: call(IPC.SESSION_GET_ALL),
  getArchivedSessions: call(IPC.SESSION_GET_ARCHIVED),
  getTerminals: call(IPC.TERMINAL_GET_ALL),
  getTerminalsBySession: call(IPC.TERMINAL_GET_BY_SESSION, "session"),
  agentStates: call(IPC.AGENT_STATES),
  getAgents: call(IPC.AGENT_GET_ALL),
  getAgentAccounts: call(IPC.AGENT_ACCOUNT_GET_ALL),
  getSavedAgents: call(IPC.SAVED_AGENT_GET_ALL),
  getAgentSchedules: call(IPC.SCHEDULE_GET_ALL),
  getSetting: fixed(IPC.SETTINGS_GET, "settingKey", 2),
  getAppInfo: call(IPC.APP_GET_INFO),
  getTaskEnvironments: call(IPC.ENV_TASK_GET_ALL),
  getEnvironmentStatus: call(IPC.ENV_STATUS),
  getPendingPermissions: call(IPC.PERMISSION_PENDING),
  getMemoryStatus: call(IPC.MEMORY_STATUS),
  getNexMcpStatus: call(IPC.NEX_MCP_STATUS),
  "usage.getSummary": call(IPC.USAGE_GET_SUMMARY),
  "usage.refresh": call(IPC.USAGE_REFRESH),
  "usage.watchStart": { ...call(IPC.USAGE_WATCH_START), stop: IPC.USAGE_WATCH_STOP },
  "usage.watchStop": call(IPC.USAGE_WATCH_STOP),
  watchTranscript: watch(IPC.TRANSCRIPT_WATCH_START, IPC.TRANSCRIPT_WATCH_STOP, "terminal"),
  watchWorktree: watch(IPC.GIT_WATCH_START, IPC.GIT_WATCH_STOP, "worktreePath"),
  watchSessionFiles: watch(IPC.SESSION_FILES_WATCH_START, IPC.SESSION_FILES_WATCH_STOP, "session"),
  agentSend: fixed(IPC.AGENT_SEND, "agentMessage", 2),
  agentInterrupt: call(IPC.AGENT_INTERRUPT, "session", [oneOf("interrupt", "stop")]),
  agentWarm: call(IPC.AGENT_WARM, "session"),
  getAgentSettings: call(IPC.AGENT_SETTINGS_GET, "session"),
  configureAgent: call(IPC.AGENT_CONFIGURE, "session", [agentSettings]),
  agentModels: call(IPC.AGENT_MODELS_GET),
  agentCommands: call(IPC.AGENT_COMMANDS_GET, "session"),
  lastAgentContext: call(IPC.AGENT_CONTEXT_LAST, "session"),
  agentContext: call(IPC.AGENT_CONTEXT, "session"),
  getAgentTasks: call(IPC.AGENT_TASKS_ALL),
  stopAgentTask: call(IPC.AGENT_STOP_TASK, "session", [text(MAX_NAME)]),
  getBackgroundCommands: call(IPC.AGENT_BACKGROUND_ALL),
  readTranscript: call(IPC.TRANSCRIPT_READ, "terminal", [transcriptCursor]),
  readSubagentTranscript: call(IPC.SUBAGENT_TRANSCRIPT, "terminal", [text(MAX_NAME)]),
  getMemoryEvents: call(IPC.MEMORY_EVENTS, "session"),
  mcpStatus: call(IPC.AGENT_MCP_STATUS, "session"),
  mcpToggle: call(IPC.AGENT_MCP_TOGGLE, "session", [text(MAX_NAME), flag]),
  mcpReconnect: call(IPC.AGENT_MCP_RECONNECT, "session", [text(MAX_NAME)]),
  answerPermission: fixed(IPC.PERMISSION_ANSWER, "permissionAnswer", 2),
  seeRun: call(IPC.SESSION_SEE_RUN, "session"),
  updateSession: fixed(IPC.SESSION_UPDATE, "sessionUpdate", 2),
  restoreSession: call(IPC.SESSION_RESTORE, "session"),
  refineSessionTitle: call(IPC.SESSION_REFINE_TITLE, "session", [text(MAX_MESSAGE), refineOptions]),
  getWorktreeDiff: call(IPC.GIT_WORKTREE_DIFF, "worktreePath", [diffOptions]),
  readWorktreeFileVersions: fixed(IPC.GIT_WORKTREE_FILE_VERSIONS, "fileVersions", 1),
  countUncommitted: call(IPC.GIT_UNCOMMITTED, "worktreePath"),
  readSessionNotes: call(IPC.SESSION_NOTES_READ, "session"),
  writeSessionNotes: call(IPC.SESSION_NOTES_WRITE, "session", [text(MAX_NOTES)]),
  unpushedCount: call(IPC.GIT_UNPUSHED, "session"),
  pushTask: call(IPC.GIT_PUSH, "session"),
  getTerminalRuntimes: call(IPC.TERMINAL_RUNTIMES),
  listWorktreeFiles: call(IPC.WORKTREE_LIST_FILES, "knownPath"),
  startChat: fixed(IPC.CHAT_START, "chatStart", 1),
  isGitRepo: call(IPC.GIT_IS_REPO, "projectPath"),
  detectBaseBranch: call(IPC.GIT_DETECT_BASE_BRANCH, "projectPath"),
  listBranches: call(IPC.GIT_LIST_BRANCHES, "projectPath"),
  getAgentVersion: call(IPC.AGENT_VERSION, "agent"),
  createPullRequest: call(IPC.GIT_CREATE_PR, "session"),
  runQuickCommand: fixed(IPC.TERMINAL_RUN_QUICK, "quickCommand", 2),
  stopQuickCommand: fixed(IPC.TERMINAL_STOP_QUICK, "quickCommand", 2),
  startTaskEnvironment: call(IPC.ENV_TASK_START, "session"),
  pauseTaskEnvironment: call(IPC.ENV_TASK_PAUSE, "session"),
  restartTaskEnvironment: fixed(IPC.ENV_TASK_RESTART, "envRestart", 2),
  getTaskEnvironmentSize: call(IPC.ENV_TASK_SIZE, "session"),
  deleteSession: fixed(IPC.SESSION_DELETE, "sessionClose", 2),
  startWork: fixed(IPC.WORK_START, "workStart", 1),
  runSavedAgent: fixed(IPC.SAVED_AGENT_RUN, "savedAgentRun", 1),
};

export interface PhoneMethodSpec {
  guard: Guard;
  arity: number;
}

export const PHONE_METHODS: Readonly<Record<PhoneMethod, PhoneMethodSpec>> = {
  mobilePreviewTicket: { guard: "session", arity: 1 },
  mobileBrowserFrame: { guard: "session", arity: 1 },
  mobilePushKey: { guard: "none", arity: 0 },
  mobilePushSubscribe: { guard: "pushSubscription", arity: 1 },
  mobilePushUnsubscribe: { guard: "none", arity: 0 },
};

export const mobileChannels = (): IPCChannel[] =>
  Object.values(MOBILE_METHODS).flatMap((spec) =>
    spec.stop ? [spec.channel, spec.stop] : [spec.channel],
  );

export const PHONE_SETTING_KEYS: ReadonlySet<string> = new Set(["app-prefs", "preferences"]);

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const MAX_TITLE_LENGTH = 200;
const GONE = "This task isn't on your Mac anymore";
const ANSWERED = "Someone already answered this on your Mac";
const QUESTION_TOOLS = new Set(["AskUserQuestion"]);

type Checked = unknown[] | { error: string };

function known(
  set: ReadonlySet<string>,
  value: unknown,
  error: string,
): string | { error: string } {
  return typeof value === "string" && set.has(value) ? value : { error };
}

function messageBlock(block: unknown): Record<string, unknown> | null {
  if (!isRecord(block)) return null;
  if (block.type === "text" && typeof block.text === "string") {
    return { type: "text", text: block.text };
  }
  const source = block.source;
  if (
    block.type === "image" &&
    isRecord(source) &&
    source.type === "base64" &&
    typeof source.media_type === "string" &&
    IMAGE_TYPES.has(source.media_type) &&
    typeof source.data === "string"
  ) {
    return {
      type: "image",
      source: { type: "base64", media_type: source.media_type, data: source.data },
    };
  }
  return null;
}

function agentMessage(content: unknown): unknown {
  if (typeof content === "string") return content;
  if (!Array.isArray(content) || content.length === 0) return null;
  const blocks = content.map(messageBlock);
  return blocks.every(Boolean) ? blocks : null;
}

function sessionUpdate(input: unknown): Record<string, unknown> | null {
  if (!isRecord(input)) return null;
  const update: Record<string, unknown> = {};
  if (typeof input.title === "string" && input.title.trim()) {
    update.title = input.title.trim().slice(0, MAX_TITLE_LENGTH);
  }
  if (typeof input.minimized === "boolean") update.minimized = input.minimized;
  return Object.keys(update).length > 0 ? update : null;
}

function permissionAnswer(answer: unknown, tool: string): Record<string, unknown> | null {
  if (!isRecord(answer)) return null;
  if (answer.behavior === "deny") {
    return typeof answer.message === "string"
      ? { behavior: "deny", message: answer.message.slice(0, MAX_MESSAGE) }
      : { behavior: "deny" };
  }
  if (answer.behavior !== "allow") return null;
  const allowed: Record<string, unknown> = { behavior: "allow" };
  if (answer.remember === true) allowed.remember = true;
  if (answer.updatedInput !== undefined) {
    if (!QUESTION_TOOLS.has(tool) || !isRecord(answer.updatedInput)) return null;
    allowed.updatedInput = answer.updatedInput;
  }
  return allowed;
}

export function isRelativePath(path: unknown): path is string {
  if (typeof path !== "string" || !path || path.length > 4096) return false;
  if (path.startsWith("/") || path.includes("\0")) return false;
  return path.split("/").every((segment) => segment !== ".." && segment !== "");
}

function fileVersions(input: unknown, ctx: GuardContext): Record<string, unknown> | null {
  if (!isRecord(input)) return null;
  const { worktreePath, path, prevPath, baseBranch } = input;
  if (typeof worktreePath !== "string" || !ctx.worktreePaths.has(worktreePath)) return null;
  if (!isRelativePath(path)) return null;
  if (prevPath !== undefined && prevPath !== null && !isRelativePath(prevPath)) return null;
  const base =
    baseBranch === undefined || baseBranch === "" || baseBranch === null
      ? undefined
      : typeof baseBranch === "string" && isSafeRef(baseBranch)
        ? baseBranch
        : null;
  if (base === null) return null;
  return {
    worktreePath,
    path,
    ...(typeof prevPath === "string" && { prevPath }),
    ...(base && { baseBranch: base }),
  };
}

function optionalId(set: ReadonlySet<string>, value: unknown): string | undefined | null {
  if (value === undefined || value === null) return undefined;
  return typeof value === "string" && set.has(value) ? value : null;
}

function chatStart(input: unknown, ctx: GuardContext): Record<string, unknown> | null {
  if (!isRecord(input)) return null;
  if (typeof input.workspaceId !== "string" || !ctx.workspaceIds.has(input.workspaceId)) {
    return null;
  }
  const projectId = optionalId(ctx.projectIds, input.projectId);
  const agentId = optionalId(ctx.agentIds, input.agentId);
  const accountId = optionalId(ctx.accountIds, input.accountId);
  if (projectId === null || agentId === null || accountId === null) return null;
  const settings =
    input.agentSettings === undefined ? undefined : agentSettings(input.agentSettings);
  if (settings === REJECT) return null;
  if (input.title !== undefined && typeof input.title !== "string") return null;
  if (input.prompt !== undefined && typeof input.prompt !== "string") return null;
  return {
    workspaceId: input.workspaceId,
    ...(projectId && { projectId }),
    ...(agentId && { agentId }),
    ...(accountId && { accountId }),
    ...(typeof input.title === "string" && { title: input.title.slice(0, MAX_TITLE_LENGTH) }),
    ...(typeof input.prompt === "string" && { prompt: input.prompt.slice(0, MAX_MESSAGE) }),
    ...(settings !== undefined && { agentSettings: settings }),
  };
}

const MAX_ENDPOINT = 2048;
const PUSH_KEY = /^[A-Za-z0-9_-]{16,200}={0,2}$/;
const P256_POINT_BYTES = 65;
const UNCOMPRESSED_POINT = 0x04;
const MIN_AUTH_BYTES = 16;

const keyBytes = (value: unknown) =>
  typeof value === "string" && PUSH_KEY.test(value) ? Buffer.from(value, "base64url") : null;

function pushKeys(p256dh: unknown, auth: unknown): boolean {
  const point = keyBytes(p256dh);
  const secret = keyBytes(auth);
  if (!point || point.length !== P256_POINT_BYTES || point[0] !== UNCOMPRESSED_POINT) return false;
  return secret !== null && secret.length >= MIN_AUTH_BYTES;
}

export function pushSubscription(input: unknown): Record<string, unknown> | null {
  if (!isRecord(input) || !isRecord(input.keys)) return null;
  const { endpoint } = input;
  const { p256dh, auth } = input.keys;
  if (typeof endpoint !== "string" || endpoint.length > MAX_ENDPOINT) return null;
  if (!isPushEndpoint(endpoint)) return null;
  if (!pushKeys(p256dh, auth)) return null;
  return { endpoint, keys: { p256dh, auth } };
}

const TASK_NAME = /^[a-z0-9][a-z0-9-]{0,199}$/;

function optionalText(value: unknown, max: number): string | undefined | null {
  if (value === undefined) return undefined;
  return typeof value === "string" ? value.slice(0, max) : null;
}

function optionalSettings(value: unknown): unknown {
  if (value === undefined) return undefined;
  const settings = agentSettings(value);
  return settings === REJECT ? null : settings;
}

function workStart(input: unknown, ctx: GuardContext): Record<string, unknown> | null {
  if (!isRecord(input)) return null;
  if (typeof input.projectId !== "string" || !ctx.projectIds.has(input.projectId)) return null;
  if (typeof input.name !== "string" || !TASK_NAME.test(input.name)) return null;
  const agentId = optionalId(ctx.agentIds, input.agentId);
  const accountId = optionalId(ctx.accountIds, input.accountId);
  const title = optionalText(input.title, MAX_TITLE_LENGTH);
  const prompt = optionalText(input.prompt, MAX_MESSAGE);
  const settings = optionalSettings(input.agentSettings);
  const { baseBranch, environment } = input;
  const base =
    baseBranch === undefined || baseBranch === ""
      ? undefined
      : typeof baseBranch === "string" && isSafeRef(baseBranch)
        ? baseBranch
        : null;
  if ([agentId, accountId, title, prompt, settings, base].includes(null)) return null;
  if (environment !== undefined && typeof environment !== "boolean") return null;
  return {
    projectId: input.projectId,
    name: input.name,
    ...(title !== undefined && { title }),
    ...(agentId && { agentId }),
    ...(accountId && { accountId }),
    ...(base && { baseBranch: base }),
    ...(prompt !== undefined && { prompt }),
    ...(settings !== undefined && { agentSettings: settings }),
    ...(environment !== undefined && { environment }),
  };
}

function savedAgentRun(input: unknown, ctx: GuardContext): Record<string, unknown> | null {
  if (!isRecord(input)) return null;
  if (typeof input.agentId !== "string" || !ctx.savedAgentIds.has(input.agentId)) return null;
  if (typeof input.message !== "string" || input.message.length > MAX_MESSAGE) return null;
  const content = input.content === undefined ? undefined : agentMessage(input.content);
  const title = optionalText(input.title, MAX_TITLE_LENGTH);
  const settings = optionalSettings(input.agentSettings);
  const projectId = input.projectId === null ? null : optionalId(ctx.projectIds, input.projectId);
  if ([content, title, settings].includes(null)) return null;
  if (input.projectId !== null && projectId === null) return null;
  return {
    agentId: input.agentId,
    message: input.message,
    ...(content !== undefined && { content }),
    ...(title !== undefined && { title }),
    ...(settings !== undefined && { agentSettings: settings }),
    ...(projectId !== undefined && { projectId }),
  };
}

export function validateArgs(guard: Guard, args: readonly unknown[], ctx: GuardContext): Checked {
  const [first, second, ...rest] = args;
  const check = (set: ReadonlySet<string>, error: string): Checked => {
    const value = known(set, first, error);
    return typeof value === "string" ? [value, ...args.slice(1)] : value;
  };
  switch (guard) {
    case "none":
      return [...args];
    case "session":
      return check(ctx.sessionIds, GONE);
    case "terminal":
      return check(ctx.terminalIds, "This conversation isn't on your Mac anymore");
    case "project":
      return check(ctx.projectIds, "This project isn't on your Mac anymore");
    case "agent":
      return check(ctx.agentIds, PHONE_UNAVAILABLE);
    case "worktreePath":
      return check(ctx.worktreePaths, PHONE_UNAVAILABLE);
    case "projectPath":
      return check(ctx.projectPaths, PHONE_UNAVAILABLE);
    case "settingKey":
      return typeof first === "string" && PHONE_SETTING_KEYS.has(first)
        ? [first, second, ...rest]
        : { error: PHONE_UNAVAILABLE };
    case "sessionUpdate": {
      const id = known(ctx.sessionIds, first, GONE);
      if (typeof id !== "string") return id;
      const update = sessionUpdate(second);
      return update ? [id, update] : { error: PHONE_UNAVAILABLE };
    }
    case "agentMessage": {
      const id = known(ctx.sessionIds, first, GONE);
      if (typeof id !== "string") return id;
      const content = agentMessage(second);
      return content ? [id, content] : { error: "The phone can only send text and images" };
    }
    case "permissionAnswer": {
      const tool = typeof first === "string" ? ctx.permissionTools.get(first) : undefined;
      if (tool === undefined) return { error: ANSWERED };
      const answer = permissionAnswer(second, tool);
      return answer ? [first, answer] : { error: PHONE_UNAVAILABLE };
    }
    case "fileVersions": {
      const input = fileVersions(first, ctx);
      return input ? [input] : { error: PHONE_UNAVAILABLE };
    }
    case "chatStart": {
      const input = chatStart(first, ctx);
      return input ? [input] : { error: PHONE_UNAVAILABLE };
    }
    case "knownPath":
      return typeof first === "string" &&
        (ctx.worktreePaths.has(first) || ctx.projectPaths.has(first))
        ? [first]
        : { error: PHONE_UNAVAILABLE };
    case "quickCommand": {
      const id = known(ctx.sessionIds, first, GONE);
      if (typeof id !== "string") return id;
      const names = ctx.quickCommands.get(id) ?? [];
      return typeof second === "string" && names.includes(second)
        ? [id, second]
        : { error: "This project has no quick command with that name" };
    }
    case "envRestart": {
      const id = known(ctx.sessionIds, first, GONE);
      if (typeof id !== "string") return id;
      if (second === undefined || second === null) return [id];
      const services = ctx.envServices.get(id) ?? [];
      return typeof second === "string" && services.includes(second)
        ? [id, second]
        : { error: "This task's environment has no service with that name" };
    }
    case "sessionClose": {
      const id = known(ctx.sessionIds, first, GONE);
      return typeof id === "string" ? [id, true] : id;
    }
    case "workStart": {
      const input = workStart(first, ctx);
      return input ? [input] : { error: PHONE_UNAVAILABLE };
    }
    case "savedAgentRun": {
      const input = savedAgentRun(first, ctx);
      return input ? [input] : { error: PHONE_UNAVAILABLE };
    }
    case "pushSubscription": {
      const input = pushSubscription(first);
      return input ? [input] : { error: "This phone's notifications can't be turned on" };
    }
  }
}

function applyRules(spec: MethodSpec, args: unknown[]): Checked {
  if (!spec.rest) return args;
  const offset = spec.arity - spec.rest.length;
  const checked = [...args];
  for (const [index, rule] of spec.rest.entries()) {
    const value = rule(args[offset + index]);
    if (value === REJECT) return { error: PHONE_UNAVAILABLE };
    checked[offset + index] = value;
  }
  return checked;
}

export function checkCall(
  method: string,
  args: unknown,
  ctx: GuardContext,
): { spec: MethodSpec; args: unknown[] } | { error: string } {
  if (!Object.hasOwn(MOBILE_METHODS, method)) return { error: PHONE_UNAVAILABLE };
  if (!Array.isArray(args)) return { error: PHONE_UNAVAILABLE };
  const spec = MOBILE_METHODS[method as MobileMethod];
  const checked = validateArgs(spec.guard, args.slice(0, spec.arity), ctx);
  if (!Array.isArray(checked)) return checked;
  const ruled = applyRules(spec, checked.slice(0, spec.arity));
  if (!Array.isArray(ruled)) return ruled;
  return { spec, args: ruled.slice(0, spec.arity) };
}

export function checkPhoneCall(
  method: string,
  args: unknown,
  ctx: GuardContext,
): { method: PhoneMethod; args: unknown[] } | { error: string } {
  if (!Object.hasOwn(PHONE_METHODS, method) || !Array.isArray(args)) {
    return { error: PHONE_UNAVAILABLE };
  }
  const spec = PHONE_METHODS[method as PhoneMethod];
  const checked = validateArgs(spec.guard, args.slice(0, spec.arity), ctx);
  return Array.isArray(checked)
    ? { method: method as PhoneMethod, args: checked.slice(0, spec.arity) }
    : checked;
}

export const MOBILE_EVENTS: ReadonlySet<string> = new Set([
  IPC.SESSION_CHANGED,
  IPC.AGENT_STATE,
  IPC.AGENT_MODELS,
  IPC.AGENT_COMMANDS,
  IPC.PERMISSION_REQUEST,
  IPC.PERMISSION_RESOLVED,
  IPC.ENV_TASK_PROGRESS,
  IPC.SAVED_AGENTS_CHANGED,
  IPC.SCHEDULES_CHANGED,
  IPC.MEMORY_EVENT,
  IPC.MEMORY_CHANGED,
  IPC.WORK_START_PROGRESS,
  IPC.TERMINAL_STATUS,
  IPC.TERMINAL_RUNTIME,
]);

const SESSION_EVENTS: ReadonlySet<string> = new Set([
  IPC.AGENT_EVENT,
  IPC.AGENT_TASKS,
  IPC.AGENT_BACKGROUND,
]);

const NEX_COMMANDS: ReadonlySet<string> = new Set([
  "notes-changed",
  "browser-activity",
  "browser-open",
  "notify",
  "open-task",
]);

const SENDER_EVENTS: ReadonlySet<string> = new Set([
  IPC.GIT_WORKTREE_CHANGED,
  IPC.TRANSCRIPT_CHANGED,
  IPC.USAGE_CHANGED,
  IPC.SESSION_FILES_CHANGED,
]);

export function eventAllowed(
  channel: string,
  payload: unknown,
  watched: ReadonlySet<string>,
): boolean {
  if (MOBILE_EVENTS.has(channel)) return true;
  if (SESSION_EVENTS.has(channel)) {
    return isRecord(payload) && typeof payload.sessionId === "string"
      ? watched.has(payload.sessionId)
      : false;
  }
  if (channel === IPC.NEX_COMMAND) {
    return isRecord(payload) && typeof payload.type === "string" && NEX_COMMANDS.has(payload.type);
  }
  return false;
}

export const senderEventAllowed = (channel: string) => SENDER_EVENTS.has(channel);
