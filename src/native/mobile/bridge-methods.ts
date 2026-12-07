export const MOBILE_METHOD_NAMES = [
  "getWorkspaces",
  "getPersonalWorkspace",
  "ensurePersonalWorkspace",
  "getProjects",
  "getSessions",
  "getArchivedSessions",
  "getTerminals",
  "getTerminalsBySession",
  "agentStates",
  "getAgents",
  "getAgentAccounts",
  "getSavedAgents",
  "getAgentSchedules",
  "getSetting",
  "getAppInfo",
  "getTaskEnvironments",
  "getEnvironmentStatus",
  "getPendingPermissions",
  "getMemoryStatus",
  "getNexMcpStatus",
  "usage.getSummary",
  "usage.refresh",
  "usage.watchStart",
  "usage.watchStop",
  "watchTranscript",
  "watchWorktree",
  "watchSessionFiles",
  "agentSend",
  "agentInterrupt",
  "agentWarm",
  "getAgentSettings",
  "configureAgent",
  "agentModels",
  "agentCommands",
  "lastAgentContext",
  "agentContext",
  "getAgentTasks",
  "stopAgentTask",
  "getBackgroundCommands",
  "readTranscript",
  "readSubagentTranscript",
  "getMemoryEvents",
  "mcpStatus",
  "mcpToggle",
  "mcpReconnect",
  "answerPermission",
  "seeRun",
  "updateSession",
  "restoreSession",
  "refineSessionTitle",
  "getWorktreeDiff",
  "readWorktreeFileVersions",
  "countUncommitted",
  "readSessionNotes",
  "writeSessionNotes",
  "unpushedCount",
  "pushTask",
  "getTerminalRuntimes",
  "listWorktreeFiles",
  "startChat",
  "isGitRepo",
  "detectBaseBranch",
  "listBranches",
  "getAgentVersion",
  "createPullRequest",
  "runQuickCommand",
  "stopQuickCommand",
  "startTaskEnvironment",
  "pauseTaskEnvironment",
  "restartTaskEnvironment",
  "getTaskEnvironmentSize",
  "deleteSession",
  "startWork",
  "runSavedAgent",
] as const;

export type MobileMethod = (typeof MOBILE_METHOD_NAMES)[number];

export const PHONE_METHOD_NAMES = [
  "mobilePreviewTicket",
  "mobileBrowserFrame",
  "mobilePushKey",
  "mobilePushSubscribe",
  "mobilePushUnsubscribe",
] as const;

export type PhoneMethod = (typeof PHONE_METHOD_NAMES)[number];

export const MOBILE_WATCH_METHODS = [
  "watchTranscript",
  "watchWorktree",
  "watchSessionFiles",
] as const;

export type MobileWatchMethod = (typeof MOBILE_WATCH_METHODS)[number];

export const PHONE_UNAVAILABLE = "Not available on the phone";

export const MAX_FRAME_BYTES = 10 * 1024 * 1024;

export const FRAME_TOO_LARGE = "That’s too much to send from the phone at once";
