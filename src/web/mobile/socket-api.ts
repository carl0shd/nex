import { IPC } from "@native/ipc/channels";
import { MOBILE_METHOD_NAMES, PHONE_UNAVAILABLE } from "@native/mobile/bridge-methods";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { notifyCompact } from "@/lib/notify";
import type { ThemePreference } from "@/lib/theme";
import { useWorkspaceStore } from "@/stores/workspace.store";
import type { MobileConnection } from "./connection";
import { readPhoneTheme, writePhoneTheme } from "./phone-theme";

type NexAPI = Window["api"];
type MobileMethodName =
  | Exclude<keyof NexAPI, "usage" | "speech">
  | `usage.${keyof NexAPI["usage"] & string}`;

const BRIDGED: readonly MobileMethodName[] = MOBILE_METHOD_NAMES;
const BRIDGED_NAMES: ReadonlySet<string> = new Set(BRIDGED);
const APP_PREFS = "app-prefs";

const EVENTS: Record<string, string> = {
  onSessionChanged: IPC.SESSION_CHANGED,
  onAgentState: IPC.AGENT_STATE,
  onAgentModels: IPC.AGENT_MODELS,
  onAgentCommands: IPC.AGENT_COMMANDS,
  onAgentEvent: IPC.AGENT_EVENT,
  onAgentTasks: IPC.AGENT_TASKS,
  onBackgroundCommands: IPC.AGENT_BACKGROUND,
  onPermissionRequest: IPC.PERMISSION_REQUEST,
  onPermissionResolved: IPC.PERMISSION_RESOLVED,
  onTaskEnvironment: IPC.ENV_TASK_PROGRESS,
  onSavedAgentsChanged: IPC.SAVED_AGENTS_CHANGED,
  onSchedulesChanged: IPC.SCHEDULES_CHANGED,
  onMemoryEvent: IPC.MEMORY_EVENT,
  onMemoryChanged: IPC.MEMORY_CHANGED,
  onStartWorkStep: IPC.WORK_START_PROGRESS,
  onTerminalStatus: IPC.TERMINAL_STATUS,
  onTerminalRuntime: IPC.TERMINAL_RUNTIME,
  onNexCommand: IPC.NEX_COMMAND,
};

const WATCHERS: Record<string, { channel: string; key: string }> = {
  watchTranscript: { channel: IPC.TRANSCRIPT_CHANGED, key: "terminalId" },
  watchWorktree: { channel: IPC.GIT_WORKTREE_CHANGED, key: "worktreePath" },
  watchSessionFiles: { channel: IPC.SESSION_FILES_CHANGED, key: "sessionId" },
};

const unavailable = () => Promise.reject(new Error(PHONE_UNAVAILABLE));
const resolved =
  <T>(value: T) =>
  () =>
    Promise.resolve(value);
const nothing = () => {};
const unsubscribed = () => nothing;

function openLink(url: string): Promise<boolean> {
  try {
    const { protocol } = new URL(url);
    if (protocol !== "http:" && protocol !== "https:") return Promise.resolve(false);
  } catch {
    return Promise.resolve(false);
  }
  window.open(url, "_blank", "noopener,noreferrer");
  return Promise.resolve(true);
}

function withPhoneTheme(key: string, value: unknown): unknown {
  if (key !== APP_PREFS || typeof value !== "object" || value === null) return value;
  return { ...value, theme: readPhoneTheme() };
}

function keepPhoneTheme(key: string, value: unknown): Promise<void> {
  if (key === APP_PREFS && typeof value === "object" && value !== null && "theme" in value) {
    writePhoneTheme(value.theme as ThemePreference);
  }
  return Promise.resolve();
}

export function createSocketApi(connection: MobileConnection): NexAPI {
  const call =
    (name: string) =>
    (...args: unknown[]) =>
      connection.call(name, args);

  let usageWatch: (() => void) | null = null;
  const usage = {
    getSummary: call("usage.getSummary"),
    refresh: call("usage.refresh"),
    getStats: unavailable,
    watchStart: () => {
      usageWatch ??= connection.watch("usage.watchStart", []);
      return Promise.resolve();
    },
    watchStop: () => {
      usageWatch?.();
      usageWatch = null;
      return Promise.resolve();
    },
    onChanged: (callback: () => void) => connection.on(IPC.USAGE_CHANGED, () => callback()),
  };

  const speech = {
    available: resolved({ available: false, reason: "phone" }),
    onEvent: unsubscribed,
  };

  const local: Record<string, unknown> = {
    usage,
    speech: new Proxy(speech, {
      get: (target, name) =>
        typeof name === "string" && name in target
          ? target[name as keyof typeof target]
          : unavailable,
    }),
    agentSend: (sessionId: string, content: unknown) =>
      connection.call("agentSend", [sessionId, content]).catch((error: unknown) => {
        useWorkspaceStore.getState().setAgentRunning(sessionId, false);
        notifyCompact({ tone: "red", title: ipcErrorMessage(error) });
      }),
    getSetting: (key: string, fallback: unknown) =>
      connection.call("getSetting", [key, fallback]).then((value) => withPhoneTheme(key, value)),
    setSetting: keepPhoneTheme,
    openExternalUrl: openLink,
    showWindow: resolved(undefined),
    setDockBadge: resolved(undefined),
    playSound: resolved(undefined),
    applyBackgroundPreferences: resolved(undefined),
    viewTaskEnvironment: resolved(undefined),
    openInFinder: resolved(false),
    openWith: resolved(false),
    openInVSCode: resolved(false),
    pathForFile: () => "",
    listClaudeSessions: resolved([]),
    setZoomFactor: nothing,
    ptyWrite: nothing,
    ptyResize: nothing,
    browserAttach: nothing,
    browserDetach: nothing,
  };

  for (const [name, { channel, key }] of Object.entries(WATCHERS)) {
    local[name] = (id: string, callback: () => void) => {
      const off = connection.on(channel, (payload) => {
        if ((payload as Record<string, unknown> | null)?.[key] === id) callback();
      });
      const stop = connection.watch(name, [id]);
      return () => {
        off();
        stop();
      };
    };
  }

  const made = new Map<string, unknown>();
  const make = (name: string): unknown => {
    if (Object.hasOwn(local, name)) return local[name];
    if (Object.hasOwn(EVENTS, name)) {
      return (callback: (payload: unknown) => void) => connection.on(EVENTS[name], callback);
    }
    if (/^on[A-Z]/.test(name)) return unsubscribed;
    if (BRIDGED_NAMES.has(name)) return call(name);
    return unavailable;
  };

  return new Proxy({} as NexAPI, {
    get(_target, name) {
      if (typeof name !== "string" || name === "then") return undefined;
      if (!made.has(name)) made.set(name, make(name));
      return made.get(name);
    },
  });
}
