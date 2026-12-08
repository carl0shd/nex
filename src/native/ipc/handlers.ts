import { app, ipcMain, dialog, shell, BrowserWindow } from "electron";
import {
  attachPanel,
  clearBrowsingData,
  detachPanel,
  savePanelScreenshot,
} from "@native/browser/agent-browser";
import { installedApps, listShells, openWith, playSound } from "@native/main/preferences";
import { spawn } from "child_process";
import {
  statSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  readdirSync,
  rmSync,
} from "fs";
import { dirname, extname, join } from "path";
import { IPC } from "./channels";
import {
  environmentLogPath,
  getEnvironmentStatus,
  onSetupProgress,
  removeProjectEnvironments,
  repairAddresses,
  restartEnvironments,
  setupEnvironments,
  uninstallEnvironments,
} from "@native/environments/service";
import {
  checkProjectEnvironment,
  stopProjectCheck,
  environmentCheck,
  onCheckProgress,
} from "@native/environments/check";
import { detectEnvironment } from "@native/environments/detect";
import {
  deleteTaskEnvironment,
  forgetProjectEnvironments,
  initTaskEnvironments,
  onTaskEnvironment,
  openTaskEnvironmentLogs,
  pauseIdleTaskEnvironments,
  pauseTaskEnvironment,
  restartTaskEnvironment,
  taskEnvironmentFailureLog,
  taskEnvironmentProblem,
  startTaskEnvironment,
  taskEnvironmentSize,
  taskEnvironments,
  viewTaskEnvironment,
} from "@native/environments/task-env";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as settings from "@native/db/repositories/settings.repo";
import * as agentRepo from "@native/db/repositories/agent.repo";
import * as agentAccountRepo from "@native/db/repositories/agent-account.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import {
  spawnTerminal,
  writeToTerminal,
  resizeTerminal,
  killTerminal,
  getSnapshot,
  attachTerminal,
  detachAllTerminals,
  detachTerminal,
  getTerminalRuntimes,
  isAlive,
  isTerminalFresh,
  markTerminalFresh,
  unmarkTerminalFresh,
} from "@native/pty/manager";
import { getAgentResumeAdapter } from "@native/agents/resume";
import { backgroundCommands } from "@native/agents/background-tracker";
import { getStatusMarkers } from "@native/agents/status-markers";
import { detectAvailableAgents, installAgent } from "@native/agents/detect";
import { createTerminalForSession } from "@native/agents/agent-terminal";
import { cloneAgentAccount } from "@native/agents/clone-account";
import {
  readSubagentTranscript,
  readTranscript,
  watchTranscript,
  type TranscriptCursor,
} from "@native/agents/transcript";
import { readAgentSettings, type AgentSettings } from "@native/agents/agent-settings";
import type { McpAddInput } from "@native/agents/mcp-servers";
import {
  agentCommands,
  agentStates,
  configureAgent,
  mcpAdd,
  mcpReconnect,
  mcpRemove,
  agentContext,
  closeAgent,
  lastAgentContext,
  mcpSignIn,
  mcpStatus,
  mcpToggle,
  warmAgent,
  type AgentMessage,
  interruptAgent,
  refreshAllAgentSpawns,
  sendToAgent,
  stopAgentTask,
  switchAgentAccount,
} from "@native/agents/agent-runner";
import { agentTasks } from "@native/agents/agent-task-tracker";
import { setAttention } from "@native/agents/attention";
import { listClaudeSessions } from "@native/agents/claude-sessions";
import {
  answerPermission,
  pendingPermissions,
  type PermissionAnswer,
} from "@native/agents/permissions";
import {
  cancelSignIn,
  discardSignIn,
  finishSignIn,
  signInAccount,
  reauthAccount,
} from "@native/agents/sign-in";
import { savedAgentModels } from "@native/agents/agent-models";
import {
  agentCommand,
  getAgentVersion,
  setAgentCommand,
  upgradeAgent,
} from "@native/agents/version";
import { findLocalRepos } from "@native/git/discover";
import { inspectRepo } from "@native/git/inspect";
import { detectGit, cloneRepository } from "@native/git/clone";
import { detectGh, listGithubOwners, listGithubRepos, cloneGithubRepo } from "@native/git/github";
import { getNexDir } from "@native/paths";
import {
  detectBaseBranch,
  isGitRepo,
  listBranches,
  listWorktreeFiles,
  getWorktreePatch,
  getWorktreeTotals,
  readWorktreeFileVersions,
  discardWorktreeFileChanges,
  removeWorktree,
  deleteBranch,
  type WorktreeDiffOptions,
  type WorktreeFileVersionsInput,
  countUncommitted,
} from "@native/git/git";
import { watchWorktree } from "@native/git/watcher";
import { viewedWorktreeTier } from "@native/jobs/tiers";
import { scanAllTranscripts, watchTranscripts } from "@native/usage/ingest";
import { getUsageStats, getUsageSummary, invalidateLimitsCache } from "@native/usage/service";
import type { UsageGranularity } from "@native/usage/types";
import { showMainWindow } from "@native/main/app-window";
import {
  speechAvailable,
  listSpeechDevices,
  listSpeechLocales,
  requestSpeechAuth,
  startSpeech,
  stopSpeech,
  cancelSpeech,
} from "@native/speech/manager";
import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as agentScheduleRepo from "@native/db/repositories/agent-schedule.repo";
import type {
  AgentScheduleInput,
  CreateProjectInput,
  CreateSavedAgentInput,
  ProjectEnvironment,
  RunSavedAgentInput,
  StartChatInput,
  Terminal,
  UpdateSavedAgentInput,
} from "@native/db/types";
import { startChat } from "@native/chats/start-chat";
import { archiveChat, deleteChat, removeConversationLeftovers } from "@native/chats/close";
import { dropPendingMove, onSessionMoved, sessionMoves } from "@native/chats/branch-move";
import { forceBranch } from "@native/chats/start-branch";
import { publishSession } from "@native/chats/session-events";
import { refineSessionTitle } from "@native/chats/refine-title";
import { listSessionFiles, readSessionFile, watchSessionFiles } from "@native/chats/chat-files";
import { runSavedAgent } from "@native/saved-agents/run";
import { rescheduleAgent, runScheduleNow, seeRun } from "@native/saved-agents/scheduler";
import { draftAgentFromChat, startAgentInterview } from "@native/saved-agents/drafts";
import {
  forgetMemory,
  getMemory,
  memoryEvents,
  memoryStatus,
  openMemoryFolder,
  searchMemory,
  setClaudeOwnMemory,
  setMemoryEnabled,
  setProjectMemory,
  setWorkspaceMemory,
  setupMemory,
} from "@native/memory";
import type { MemoryRef, MemoryScope } from "@native/memory/types";
import { nexMcpStatus } from "@native/nex-mcp";
import { applyBackgroundPreferences } from "@native/main/background";
import type { EnvCheckInput } from "@native/environments/types";
import type { AgentResumeAdapter, SessionTrackerHandle } from "@native/agents/resume";

interface AgentSpawnPlan {
  args: string[];
  trackerFactory?: () => SessionTrackerHandle | null;
}

function pickUnclaimedSessionId(terminal: Terminal, adapter: AgentResumeAdapter): string | null {
  const claimed = new Set(
    terminalRepo
      .getBySession(terminal.sessionId)
      .filter((t) => t.id !== terminal.id && t.agentSessionId)
      .map((t) => t.agentSessionId as string),
  );
  const candidates = adapter.listSessionIds(terminal.cwd).filter((id) => !claimed.has(id));
  return candidates.length === 1 ? candidates[0] : null;
}

function makeTrackerFactory(
  terminal: Terminal,
  adapter: AgentResumeAdapter,
): () => SessionTrackerHandle {
  return () =>
    adapter.watchForNewSession(terminal.cwd, (sessionId) => {
      try {
        terminalRepo.setAgentSessionId(terminal.id, sessionId);
      } catch {
        /* db may be closed at shutdown */
      }
    });
}

function agentSlugFor(terminal: Terminal): string | null {
  if (terminal.type !== "agent") return null;
  const session = sessionRepo.getById(terminal.sessionId);
  const agent = session?.agentId ? agentRepo.getById(session.agentId) : null;
  return agent?.slug ?? null;
}

function planAgentSpawn(terminal: Terminal): AgentSpawnPlan | null {
  if (terminal.type !== "agent") return null;
  const session = sessionRepo.getById(terminal.sessionId);
  const agent = session?.agentId ? agentRepo.getById(session.agentId) : null;
  const adapter = getAgentResumeAdapter(agent?.slug);
  if (!agent || !adapter) return null;

  if (isTerminalFresh(terminal.id)) {
    if (terminal.agentSessionId) terminalRepo.setAgentSessionId(terminal.id, null);
    return { args: terminal.args, trackerFactory: makeTrackerFactory(terminal, adapter) };
  }

  if (terminal.agentSessionId && adapter.sessionExists(terminal.cwd, terminal.agentSessionId)) {
    return { args: adapter.buildResumeArgs(agent, terminal.agentSessionId) };
  }

  if (!terminal.agentSessionId) {
    const adopted = pickUnclaimedSessionId(terminal, adapter);
    if (adopted) {
      terminalRepo.setAgentSessionId(terminal.id, adopted);
      return { args: adapter.buildResumeArgs(agent, adopted) };
    }
  }

  if (terminal.agentSessionId) terminalRepo.setAgentSessionId(terminal.id, null);
  return { args: terminal.args, trackerFactory: makeTrackerFactory(terminal, adapter) };
}

function deleteAgentSessionFile(terminal: Terminal): void {
  if (terminal.type !== "agent" || !terminal.agentSessionId) return;
  const session = sessionRepo.getById(terminal.sessionId);
  const agent = session?.agentId ? agentRepo.getById(session.agentId) : null;
  const adapter = getAgentResumeAdapter(agent?.slug);
  adapter?.deleteSession(terminal.cwd, terminal.agentSessionId);
}

/**
 * Active worktree watchers, keyed by `${webContentsId}:${worktreePath}`.
 * Counted because several views can watch the same worktree at once.
 */
const worktreeWatchers = new Map<string, { stop: () => void; count: number }>();
interface TranscriptWatcher {
  stop: () => void;
  count: number;
  sender: Electron.WebContents;
  terminalId: string;
}

const transcriptWatchers = new Map<string, TranscriptWatcher>();

function watchTranscriptFor(sender: Electron.WebContents, terminalId: string): () => void {
  return watchTranscript(terminalId, () => {
    if (sender.isDestroyed()) return;
    sender.send(IPC.TRANSCRIPT_CHANGED, { terminalId });
  });
}

function rearmTranscriptWatchers(sessionId: string): void {
  const terminalIds = new Set(terminalRepo.getBySession(sessionId).map((terminal) => terminal.id));
  for (const entry of transcriptWatchers.values()) {
    if (!terminalIds.has(entry.terminalId)) continue;
    entry.stop();
    entry.stop = watchTranscriptFor(entry.sender, entry.terminalId);
    if (!entry.sender.isDestroyed()) {
      entry.sender.send(IPC.TRANSCRIPT_CHANGED, { terminalId: entry.terminalId });
    }
  }
}

function stopTranscriptWatchersFor(senderId: number): void {
  const prefix = `${senderId}:`;
  for (const [key, entry] of transcriptWatchers) {
    if (!key.startsWith(prefix)) continue;
    entry.stop();
    transcriptWatchers.delete(key);
  }
}

const usageWatchers = new Map<number, () => void>();

function stopUsageWatcherFor(senderId: number): void {
  const stop = usageWatchers.get(senderId);
  if (!stop) return;
  stop();
  usageWatchers.delete(senderId);
}

const ptyAttachSenders = new Set<number>();
const worktreeWatchSenders = new Set<number>();

function stopWorktreeWatchersFor(senderId: number): void {
  const prefix = `${senderId}:`;
  for (const [key, entry] of worktreeWatchers) {
    if (!key.startsWith(prefix)) continue;
    entry.stop();
    worktreeWatchers.delete(key);
  }
}

export function registerIPCHandlers(): void {
  ipcMain.handle(IPC.APP_GET_LOGIN_ITEM, () => app.getLoginItemSettings().openAtLogin);
  ipcMain.handle(IPC.APP_SET_LOGIN_ITEM, (_, openAtLogin: boolean) =>
    app.setLoginItemSettings({ openAtLogin }),
  );
  ipcMain.handle(IPC.APP_PLAY_SOUND, (_, name: string) => playSound(name));
  ipcMain.handle(IPC.APP_SET_BADGE, (_, count: number) =>
    app.dock?.setBadge(count > 0 ? String(count) : ""),
  );
  ipcMain.handle(IPC.APP_LIST_SHELLS, () => listShells());
  ipcMain.handle(IPC.APP_INSTALLED, (_, names: string[]) => installedApps(names));
  ipcMain.handle(IPC.REPOS_FIND, (_, exclude: string[]) => findLocalRepos(exclude));
  ipcMain.handle(IPC.APP_OPEN_WITH, (_, appName: string, path: string) => openWith(appName, path));
  ipcMain.handle(IPC.APP_GET_INFO, () => ({
    platform: process.platform,
    version: app.getVersion(),
    dataDir: getNexDir(),
    versions: {
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
    },
  }));

  ipcMain.handle(IPC.WORKSPACE_GET_ALL, () => workspaceRepo.getAll());
  ipcMain.handle(IPC.WORKSPACE_GET_PERSONAL, () => workspaceRepo.getPersonal());
  ipcMain.handle(IPC.WORKSPACE_ENSURE_PERSONAL, () => workspaceRepo.ensurePersonal());
  ipcMain.handle(IPC.WORKSPACE_GET_BY_ID, (_, id) => workspaceRepo.getById(id));
  ipcMain.handle(IPC.WORKSPACE_CREATE, (_, input) => workspaceRepo.create(input));
  ipcMain.handle(IPC.WORKSPACE_UPDATE, (_, id, input) => workspaceRepo.update(id, input));
  ipcMain.handle(IPC.WORKSPACE_DELETE, (_, id) => workspaceRepo.remove(id));

  ipcMain.handle(IPC.PROJECT_GET_ALL, () => projectRepo.getAll());
  ipcMain.handle(IPC.PROJECT_GET_BY_WORKSPACE, (_, workspaceId) =>
    projectRepo.getByWorkspace(workspaceId),
  );
  ipcMain.handle(IPC.PROJECT_CREATE, async (_, input: CreateProjectInput) => {
    const detect = !input.environment && (await isGitRepo(input.path));
    return projectRepo.create({
      ...input,
      environment: detect ? await detectEnvironment(input.path) : input.environment,
    });
  });
  ipcMain.handle(IPC.PROJECT_UPDATE, (_, id, input) => projectRepo.update(id, input));
  ipcMain.handle(IPC.PROJECT_DELETE, (_, id) => {
    const project = projectRepo.getById(id);
    projectRepo.remove(id);
    if (!project) return;
    forgetProjectEnvironments(project.id);
    void removeProjectEnvironments(project.path);
  });

  ipcMain.handle(IPC.SETTINGS_GET, (_, key, fallback) => settings.get(key, fallback));
  ipcMain.handle(IPC.SETTINGS_SET, (_, key, value) => settings.set(key, value));

  ipcMain.handle(IPC.AGENT_GET_ALL, () => agentRepo.getAll());
  ipcMain.handle(IPC.AGENT_GET_BY_SLUG, (_, slug) => agentRepo.getBySlug(slug));
  ipcMain.handle(IPC.AGENT_CREATE, (_, input) => agentRepo.create(input));
  ipcMain.handle(IPC.AGENT_UPDATE, (_, id, input) => agentRepo.update(id, input));
  ipcMain.handle(IPC.AGENT_DELETE, (_, id) => agentRepo.remove(id));

  ipcMain.handle(IPC.AGENT_ACCOUNT_GET_ALL, () => agentAccountRepo.getAll());
  ipcMain.handle(IPC.AGENT_ACCOUNT_GET_BY_AGENT, (_, agentId) =>
    agentAccountRepo.getByAgent(agentId),
  );
  ipcMain.handle(IPC.AGENT_ACCOUNT_CREATE, (_, input) => agentAccountRepo.create(input));
  ipcMain.handle(IPC.AGENT_ACCOUNT_UPDATE, (_, id, input) => agentAccountRepo.update(id, input));
  ipcMain.handle(IPC.AGENT_ACCOUNT_DELETE, (_, id) => agentAccountRepo.remove(id));

  ipcMain.handle(IPC.SESSION_GET_ALL, () => sessionRepo.getAll());
  ipcMain.handle(IPC.SESSION_GET_BY_PROJECT, (_, projectId) => sessionRepo.getByProject(projectId));
  ipcMain.handle(IPC.SESSION_GET_ACTIVE, () => sessionRepo.getActive());
  ipcMain.handle(IPC.SESSION_CREATE, (_, input) => sessionRepo.create(input));
  ipcMain.handle(IPC.SESSION_UPDATE, (_, id, input) => sessionRepo.update(id, input));
  ipcMain.handle(IPC.SESSION_DELETE, async (_, id: string, keepBranch = false) => {
    const session = sessionRepo.getById(id);
    if (session?.kind === "chat") return archiveChat(id);
    const removingEnvironment = deleteTaskEnvironment(id);
    closeAgent(id);
    await dropPendingMove(id);
    const terminals = terminalRepo.getBySession(id);
    for (const term of terminals) {
      if (!keepBranch) deleteAgentSessionFile(term);
      killTerminal(term.id);
      unmarkTerminalFresh(term.id);
    }
    if (session?.branch && session.worktreePath) {
      const project = projectRepo.getById(session.projectId);
      if (project && session.worktreePath !== project.path) {
        await removeWorktree(project.path, session.worktreePath).catch(() => {});
        if (!keepBranch) await deleteBranch(project.path, session.branch).catch(() => {});
      }
    }
    if (session) {
      const terminalIds = terminals.map((term) => term.id);
      await removeConversationLeftovers(session, terminalIds, keepBranch).catch(() => {});
    }
    sessionRepo.remove(id);
    void removingEnvironment.catch(() => {});
  });
  ipcMain.handle(IPC.SESSION_REORDER, (_, orderedIds: string[]) => sessionRepo.reorder(orderedIds));

  ipcMain.handle(IPC.SESSION_NOTES_READ, (_, sessionId: string): string => {
    const session = sessionRepo.getById(sessionId);
    if (!session?.notesPath || !existsSync(session.notesPath)) return "";
    return readFileSync(session.notesPath, "utf8");
  });

  ipcMain.handle(IPC.SESSION_NOTES_WRITE, (_, sessionId: string, content: string): void => {
    const session = sessionRepo.getById(sessionId);
    if (!session?.notesPath) return;
    writeFileSync(session.notesPath, content, "utf8");
  });

  ipcMain.handle(IPC.TERMINAL_GET_ALL, () => terminalRepo.getAll());
  ipcMain.handle(IPC.TERMINAL_GET_BY_SESSION, (_, sessionId: string) =>
    terminalRepo.getBySession(sessionId),
  );
  ipcMain.handle(IPC.TERMINAL_CREATE, (_, input) => {
    const terminal = terminalRepo.create(input);
    markTerminalFresh(terminal.id);
    return terminal;
  });
  ipcMain.handle(IPC.TERMINAL_CREATE_FOR_SESSION, (_, input) => createTerminalForSession(input));
  ipcMain.handle(IPC.TERMINAL_DELETE, (_, id: string) => {
    const terminal = terminalRepo.getById(id);
    if (terminal) deleteAgentSessionFile(terminal);
    killTerminal(id);
    unmarkTerminalFresh(id);
    terminalRepo.remove(id);
  });
  ipcMain.handle(IPC.TERMINAL_REORDER, (_, sessionId: string, orderedIds: string[]) =>
    terminalRepo.reorder(sessionId, orderedIds),
  );

  ipcMain.handle(IPC.PTY_ENSURE, (_, terminalId: string, cols?: number, rows?: number): boolean => {
    if (isAlive(terminalId)) return true;
    const terminal = terminalRepo.getById(terminalId);
    if (!terminal) return false;

    const plan = planAgentSpawn(terminal);

    spawnTerminal({
      id: terminal.id,
      type: terminal.type,
      command: terminal.command,
      args: plan?.args ?? terminal.args,
      cwd: terminal.cwd,
      env: terminal.env,
      cols,
      rows,
      runCommand: terminal.runCommand,
      trackerFactory: plan?.trackerFactory,
      statusMarkers: getStatusMarkers(agentSlugFor(terminal)),
    });
    return true;
  });
  ipcMain.on(IPC.PTY_WRITE, (_, terminalId: string, data: string) => {
    writeToTerminal(terminalId, data);
  });
  ipcMain.on(IPC.PTY_RESIZE, (_, terminalId: string, cols: number, rows: number) => {
    resizeTerminal(terminalId, cols, rows);
  });
  ipcMain.handle(IPC.PTY_KILL, (_, terminalId: string) => {
    killTerminal(terminalId);
  });
  ipcMain.handle(IPC.PTY_GET_SNAPSHOT, (_, terminalId: string) => getSnapshot(terminalId));
  ipcMain.handle(IPC.PTY_ATTACH, (event, terminalId: string, since: unknown) => {
    const sender = event.sender;
    if (!ptyAttachSenders.has(sender.id)) {
      ptyAttachSenders.add(sender.id);
      const senderId = sender.id;
      sender.on("did-start-navigation", (details) => {
        if (details.isMainFrame && !details.isSameDocument) detachAllTerminals();
      });
      sender.once("destroyed", () => {
        ptyAttachSenders.delete(senderId);
        detachAllTerminals();
      });
    }
    return attachTerminal(terminalId, since);
  });
  ipcMain.on(IPC.PTY_DETACH, (_, terminalId: string) => detachTerminal(terminalId));
  ipcMain.handle(IPC.TERMINAL_RUNTIMES, () => getTerminalRuntimes());

  ipcMain.handle(IPC.WINDOW_SHOW, () => showMainWindow());
  ipcMain.handle(IPC.DETECT_AGENTS, () => detectAvailableAgents());
  ipcMain.handle(IPC.AGENT_VERSION, (_, agentId: string) => getAgentVersion(agentId));
  ipcMain.handle(IPC.AGENT_UPGRADE, (_, agentId: string) => upgradeAgent(agentId));
  ipcMain.handle(IPC.AGENT_PICK_COMMAND, async (event, agentId: string) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return null;
    const current = agentCommand(agentId);
    const result = await dialog.showOpenDialog(win, {
      title: "Choose the claude binary",
      defaultPath: current ? dirname(current) : undefined,
      properties: ["openFile", "showHiddenFiles"],
    });
    const [command] = result.filePaths;
    return result.canceled || !command ? null : setAgentCommand(agentId, command);
  });
  ipcMain.handle(IPC.REPO_INSPECT, (_, path: string) => inspectRepo(path));
  ipcMain.handle(IPC.FINDER_OPEN, async (_, path: string): Promise<boolean> => {
    if (!path) return false;
    return (await shell.openPath(path)) === "";
  });
  ipcMain.handle(IPC.AGENT_INSTALL, (_, slug: string) => installAgent(slug));
  ipcMain.handle(IPC.AGENT_ACCOUNT_CLONE, (_, input) => cloneAgentAccount(input));
  ipcMain.handle(IPC.ACCOUNT_SIGN_IN, () => signInAccount());
  ipcMain.handle(IPC.ACCOUNT_SIGN_IN_CANCEL, () => cancelSignIn());
  ipcMain.handle(IPC.ACCOUNT_REAUTH, (_, accountId: string) => reauthAccount(accountId));
  ipcMain.handle(IPC.ACCOUNT_SIGN_IN_FINISH, (_, input) => finishSignIn(input));
  ipcMain.handle(IPC.ACCOUNT_SIGN_IN_DISCARD, (_, configDir: string) => discardSignIn(configDir));
  ipcMain.handle(IPC.GIT_DETECT, () => detectGit());
  ipcMain.handle(IPC.GIT_CLONE, (event, url: string, parentDir: string) =>
    cloneRepository(url, parentDir, (progress) => {
      if (!event.sender.isDestroyed()) event.sender.send(IPC.GIT_CLONE_PROGRESS, progress);
    }),
  );
  ipcMain.handle(IPC.GH_DETECT, () => detectGh());
  ipcMain.handle(IPC.GH_LIST_OWNERS, () => listGithubOwners());
  ipcMain.handle(IPC.GH_LIST_REPOS, (_, owner: string) => listGithubRepos(owner));
  ipcMain.handle(IPC.GH_CLONE, (event, nameWithOwner: string, parentDir: string) =>
    cloneGithubRepo(nameWithOwner, parentDir, (progress) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send(IPC.GIT_CLONE_PROGRESS, { ...progress, repo: nameWithOwner });
      }
    }),
  );
  ipcMain.handle(IPC.GIT_DETECT_BASE_BRANCH, (_, repoPath) => detectBaseBranch(repoPath));
  ipcMain.handle(IPC.GIT_IS_REPO, (_, repoPath) => isGitRepo(repoPath));
  ipcMain.handle(IPC.GIT_LIST_BRANCHES, (_, repoPath) => listBranches(repoPath));
  ipcMain.handle(IPC.WORKTREE_LIST_FILES, (_, worktreePath: string) =>
    listWorktreeFiles(worktreePath),
  );
  ipcMain.handle(
    IPC.GIT_WORKTREE_DIFF,
    (_, worktreePath: string, options: WorktreeDiffOptions = {}) =>
      getWorktreePatch(worktreePath, options, () => viewedWorktreeTier(worktreePath)),
  );
  ipcMain.handle(
    IPC.GIT_WORKTREE_TOTALS,
    (_, worktreePath: string, options: Pick<WorktreeDiffOptions, "baseBranch"> = {}) =>
      getWorktreeTotals(worktreePath, options, () => viewedWorktreeTier(worktreePath)),
  );
  ipcMain.handle(IPC.GIT_WORKTREE_FILE_VERSIONS, (_, input: WorktreeFileVersionsInput) =>
    readWorktreeFileVersions(input),
  );
  ipcMain.handle(IPC.GIT_DISCARD_FILE, (_, worktreePath: string, path: string, prevPath?: string) =>
    discardWorktreeFileChanges(worktreePath, path, prevPath),
  );

  ipcMain.handle(IPC.GIT_WATCH_START, (event, worktreePath: string) => {
    const key = `${event.sender.id}:${worktreePath}`;
    const existing = worktreeWatchers.get(key);
    if (existing) {
      existing.count += 1;
      return;
    }
    const stop = watchWorktree(worktreePath, () => {
      if (event.sender.isDestroyed()) return;
      event.sender.send(IPC.GIT_WORKTREE_CHANGED, { worktreePath });
    });
    worktreeWatchers.set(key, { stop, count: 1 });
    const senderId = event.sender.id;
    if (worktreeWatchSenders.has(senderId)) return;
    worktreeWatchSenders.add(senderId);
    event.sender.once("destroyed", () => {
      worktreeWatchSenders.delete(senderId);
      stopWorktreeWatchersFor(senderId);
    });
  });

  ipcMain.handle(IPC.AGENT_SEND, (_, sessionId: string, content: AgentMessage) => {
    seeRun(sessionId, "answered");
    sendToAgent(sessionId, content);
  });
  ipcMain.handle(IPC.AGENT_SWITCH_ACCOUNT, (_, sessionId: string, accountId: string) =>
    switchAgentAccount(sessionId, accountId),
  );
  ipcMain.handle(IPC.AGENT_INTERRUPT, (_, sessionId: string, reason: "interrupt" | "stop") =>
    interruptAgent(sessionId, reason === "interrupt" ? "interrupt" : "stop"),
  );
  ipcMain.handle(IPC.AGENT_STATES, () => agentStates());
  ipcMain.on(IPC.AGENT_ATTENTION, (_, report: unknown) => setAttention(report));
  ipcMain.handle(IPC.AGENT_BACKGROUND_ALL, () => backgroundCommands());
  ipcMain.handle(IPC.AGENT_TASKS_ALL, () => agentTasks());
  ipcMain.handle(IPC.CLAUDE_SESSIONS, (_, projectId: string) => listClaudeSessions(projectId));
  ipcMain.handle(IPC.AGENT_STOP_TASK, (_, sessionId: string, taskId: string) =>
    stopAgentTask(sessionId, taskId),
  );
  ipcMain.handle(IPC.AGENT_WARM, (_, sessionId: string) => warmAgent(sessionId));
  ipcMain.handle(IPC.AGENT_MCP_STATUS, (_, sessionId: string) => mcpStatus(sessionId));
  ipcMain.handle(IPC.AGENT_MCP_TOGGLE, (_, sessionId: string, name: string, enabled: boolean) =>
    mcpToggle(sessionId, name, enabled),
  );
  ipcMain.handle(IPC.AGENT_MCP_RECONNECT, (_, sessionId: string, name: string) =>
    mcpReconnect(sessionId, name),
  );
  ipcMain.handle(IPC.AGENT_MCP_SIGN_IN, (_, sessionId: string, name: string) =>
    mcpSignIn(sessionId, name),
  );
  ipcMain.handle(IPC.AGENT_CONTEXT, (_, sessionId: string) => agentContext(sessionId));
  ipcMain.handle(IPC.AGENT_CONTEXT_LAST, (_, sessionId: string) => lastAgentContext(sessionId));
  ipcMain.handle(IPC.AGENT_MCP_REMOVE, (_, sessionId: string, name: string) =>
    mcpRemove(sessionId, name),
  );
  ipcMain.handle(IPC.AGENT_MCP_ADD, (_, sessionId: string, input: McpAddInput) =>
    mcpAdd(sessionId, input),
  );
  ipcMain.handle(IPC.DIALOG_PICK_FILES, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return [];
    const result = await dialog.showOpenDialog(win, {
      properties: ["openFile", "multiSelections"],
    });
    return result.canceled ? [] : result.filePaths;
  });
  ipcMain.handle(IPC.AGENT_COMMANDS_GET, (_, sessionId: string) => agentCommands(sessionId));
  ipcMain.handle(IPC.AGENT_MODELS_GET, () => savedAgentModels());
  ipcMain.handle(IPC.GIT_UNCOMMITTED, (_, worktreePath: string) => countUncommitted(worktreePath));
  ipcMain.handle(IPC.AGENT_SETTINGS_GET, (_, sessionId: string) => readAgentSettings(sessionId));
  ipcMain.handle(IPC.AGENT_CONFIGURE, (_, sessionId: string, settings: AgentSettings) =>
    configureAgent(sessionId, settings),
  );
  ipcMain.handle(IPC.PERMISSION_PENDING, () => pendingPermissions());
  ipcMain.handle(IPC.PERMISSION_ANSWER, (_, id: string, answer: PermissionAnswer) =>
    answerPermission(id, answer),
  );
  ipcMain.handle(IPC.TRANSCRIPT_READ, (_, terminalId: string, cursor: TranscriptCursor | null) =>
    readTranscript(terminalId, cursor),
  );
  ipcMain.handle(IPC.SUBAGENT_TRANSCRIPT, (_, terminalId: string, toolUseId: string) =>
    readSubagentTranscript(terminalId, toolUseId),
  );
  ipcMain.handle(IPC.TRANSCRIPT_WATCH_START, (event, terminalId: string) => {
    const key = `${event.sender.id}:${terminalId}`;
    const existing = transcriptWatchers.get(key);
    if (existing) {
      existing.count += 1;
      return;
    }
    transcriptWatchers.set(key, {
      stop: watchTranscriptFor(event.sender, terminalId),
      count: 1,
      sender: event.sender,
      terminalId,
    });
    event.sender.once("destroyed", () => stopTranscriptWatchersFor(event.sender.id));
  });
  ipcMain.handle(IPC.TRANSCRIPT_WATCH_STOP, (event, terminalId: string) => {
    const key = `${event.sender.id}:${terminalId}`;
    const entry = transcriptWatchers.get(key);
    if (!entry) return;
    entry.count -= 1;
    if (entry.count > 0) return;
    entry.stop();
    transcriptWatchers.delete(key);
  });

  ipcMain.handle(IPC.GIT_WATCH_STOP, (event, worktreePath: string) => {
    const key = `${event.sender.id}:${worktreePath}`;
    const entry = worktreeWatchers.get(key);
    if (!entry) return;
    entry.count -= 1;
    if (entry.count > 0) return;
    entry.stop();
    worktreeWatchers.delete(key);
  });

  ipcMain.handle(IPC.DIALOG_PICK_IMAGE, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return null;
    const result = await dialog.showOpenDialog(win, {
      properties: ["openFile"],
      filters: [
        { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "svg", "gif", "ico"] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const stats = statSync(filePath);
    if (stats.size > 10 * 1024 * 1024) return null;
    const ext = extname(filePath).toLowerCase().replace(".", "");
    const mimeMap: Record<string, string> = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      webp: "image/webp",
      svg: "image/svg+xml",
      gif: "image/gif",
      ico: "image/x-icon",
    };
    const mime = mimeMap[ext] || "image/png";
    const base64 = readFileSync(filePath).toString("base64");
    return `data:${mime};base64,${base64}`;
  });

  ipcMain.handle(IPC.DIALOG_PICK_DIRECTORY, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return null;
    const result = await dialog.showOpenDialog(win, {
      properties: ["openDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(IPC.IDE_OPEN_VSCODE, (_, path: string): boolean => {
    if (!path) return false;
    const child = spawn("code", [path], { detached: true, stdio: "ignore" });
    child.on("error", () => {});
    child.unref();
    return true;
  });

  ipcMain.handle(IPC.SPEECH_AVAILABLE, () => speechAvailable());
  ipcMain.handle(IPC.SPEECH_LIST_DEVICES, () => listSpeechDevices());
  ipcMain.handle(IPC.SPEECH_LIST_LOCALES, () => listSpeechLocales());
  ipcMain.handle(IPC.SPEECH_REQUEST_AUTH, () => requestSpeechAuth());
  ipcMain.handle(
    IPC.SPEECH_START,
    (_, opts: { locale?: string; deviceId?: number; onDevice?: boolean; continuous?: boolean }) =>
      startSpeech(opts),
  );
  ipcMain.handle(IPC.SPEECH_STOP, () => stopSpeech());
  ipcMain.handle(IPC.SPEECH_CANCEL, () => cancelSpeech());

  ipcMain.handle(IPC.EXTERNAL_OPEN_URL, (_, url: string): boolean => {
    if (!url) return false;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
      void shell.openExternal(url);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle(
    IPC.SAVE_WORKSPACE_ICON,
    (_, workspaceId: string, dataUrl: string): string | null => {
      const match = dataUrl.match(/^data:image\/([^;]+);base64,(.+)$/);
      if (!match) return null;

      const mimeType = match[1];
      const ext = mimeType === "svg+xml" ? "svg" : mimeType;
      const buffer = Buffer.from(match[2], "base64");

      const dir = join(getNexDir(), "workspace-icons");
      mkdirSync(dir, { recursive: true });
      for (const old of readdirSync(dir)) {
        if (old.startsWith(`${workspaceId}`)) rmSync(join(dir, old), { force: true });
      }

      // A new name per save, so the renderer never shows the cached previous image.
      const filePath = join(dir, `${workspaceId}-${Date.now()}.${ext}`);
      writeFileSync(filePath, buffer);

      return filePath;
    },
  );

  ipcMain.handle(IPC.USAGE_GET_SUMMARY, () => getUsageSummary());

  ipcMain.handle(IPC.USAGE_GET_STATS, (_, granularity: UsageGranularity) =>
    getUsageStats(granularity),
  );

  ipcMain.handle(IPC.USAGE_REFRESH, () => {
    scanAllTranscripts();
    invalidateLimitsCache();
  });

  ipcMain.handle(IPC.USAGE_WATCH_START, (event) => {
    const senderId = event.sender.id;
    if (usageWatchers.has(senderId)) return;

    const stop = watchTranscripts(() => {
      if (event.sender.isDestroyed()) return;
      event.sender.send(IPC.USAGE_CHANGED);
    });
    usageWatchers.set(senderId, stop);
    event.sender.once("destroyed", () => stopUsageWatcherFor(senderId));
  });

  ipcMain.handle(IPC.USAGE_WATCH_STOP, (event) => stopUsageWatcherFor(event.sender.id));

  ipcMain.handle(IPC.ENV_STATUS, () => getEnvironmentStatus());
  ipcMain.handle(IPC.ENV_SETUP, () => setupEnvironments());
  ipcMain.handle(IPC.ENV_RESTART, () => restartEnvironments());
  ipcMain.handle(IPC.ENV_REPAIR_ADDRESSES, () => repairAddresses());
  ipcMain.handle(IPC.ENV_UNINSTALL, () => uninstallEnvironments());
  ipcMain.handle(IPC.ENV_SHOW_LOG, async () => !(await shell.openPath(environmentLogPath())));
  ipcMain.handle(IPC.ENV_DETECT, (_, path: string) => detectEnvironment(path));
  ipcMain.handle(IPC.ENV_DETECT_PROJECT, async (_, projectId: string) => {
    const project = projectRepo.getById(projectId);
    return project ? detectEnvironment(project.path) : null;
  });
  ipcMain.handle(
    IPC.ENV_PROJECT_GET,
    (_, projectId: string) => projectRepo.getById(projectId)?.environment ?? null,
  );
  ipcMain.handle(IPC.ENV_PROJECT_SAVE, (_, projectId: string, environment: ProjectEnvironment) =>
    projectRepo.update(projectId, { environment }),
  );
  ipcMain.handle(IPC.ENV_CHECK, (_, input: EnvCheckInput) => checkProjectEnvironment(input));
  ipcMain.handle(IPC.ENV_CHECK_STATE, (_, projectPath: string) => environmentCheck(projectPath));
  ipcMain.handle(IPC.ENV_CHECK_STOP, (_, projectPath: string) => stopProjectCheck(projectPath));
  ipcMain.handle(IPC.ENV_TASK_GET_ALL, () => taskEnvironments());
  ipcMain.handle(IPC.ENV_TASK_START, (_, sessionId: string) => startTaskEnvironment(sessionId));
  ipcMain.handle(IPC.ENV_TASK_PAUSE, (_, sessionId: string) => pauseTaskEnvironment(sessionId));
  ipcMain.handle(IPC.ENV_TASK_RESTART, (_, sessionId: string, service?: string) =>
    restartTaskEnvironment(sessionId, service),
  );
  ipcMain.handle(IPC.ENV_TASK_PROBLEM, (_, sessionId: string) => taskEnvironmentProblem(sessionId));
  ipcMain.handle(IPC.ENV_TASK_FAILURE_LOG, (_, sessionId: string) =>
    taskEnvironmentFailureLog(sessionId),
  );
  ipcMain.handle(IPC.ENV_TASK_VIEW, (_, sessionId: string | null) =>
    viewTaskEnvironment(sessionId),
  );
  ipcMain.handle(IPC.ENV_TASK_LOGS, (_, sessionId: string, service?: string) =>
    openTaskEnvironmentLogs(sessionId, service),
  );
  ipcMain.handle(IPC.ENV_TASK_SIZE, (_, sessionId: string) => taskEnvironmentSize(sessionId));
  ipcMain.handle(IPC.ENV_TASK_PAUSE_IDLE, () => pauseIdleTaskEnvironments().then(() => {}));
  const broadcast = (channel: string, payload: unknown) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send(channel, payload);
    }
  };
  onSetupProgress((state) => broadcast(IPC.ENV_SETUP_PROGRESS, state));
  onCheckProgress((state) => broadcast(IPC.ENV_CHECK_PROGRESS, state));
  onTaskEnvironment((state) => broadcast(IPC.ENV_TASK_PROGRESS, state));
  void initTaskEnvironments().catch(() => {});

  registerChatIPC();
  registerSavedAgentIPC();
  registerMemoryIPC();
  registerNexIPC();
  registerBackgroundIPC();
}

function sendToWindows(channel: string, payload?: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

const sessionFileWatchers = new Map<string, { stop: () => void; count: number }>();
const sessionFileSenders = new Set<number>();

function stopSessionFileWatchersFor(senderId: number): void {
  const prefix = `${senderId}:`;
  for (const [key, entry] of sessionFileWatchers) {
    if (!key.startsWith(prefix)) continue;
    entry.stop();
    sessionFileWatchers.delete(key);
  }
}

function registerChatIPC(): void {
  ipcMain.handle(IPC.CHAT_START, (_, input: StartChatInput) => startChat(input));
  ipcMain.handle(IPC.SESSION_GET_ARCHIVED, () => sessionRepo.getArchived());
  ipcMain.handle(IPC.SESSION_SEE_RUN, (_, id: string) => seeRun(id, "opened"));
  ipcMain.handle(IPC.SESSION_DELETE_CHAT, async (_, id: string) => {
    for (const terminal of terminalRepo.getBySession(id)) deleteAgentSessionFile(terminal);
    await deleteChat(id);
  });
  ipcMain.handle(IPC.SESSION_RESTORE, (_, id: string) => {
    const session = sessionRepo.restore(id);
    publishSession(id);
    return session;
  });
  ipcMain.handle(IPC.SESSION_REFINE_TITLE, (_, sessionId: string, message: string) =>
    refineSessionTitle(sessionId, message),
  );
  ipcMain.handle(IPC.SESSION_START_BRANCH, (_, sessionId: string) => forceBranch(sessionId));
  ipcMain.handle(IPC.SESSION_MOVES, () => sessionMoves());
  onSessionMoved((sessionId) => rearmTranscriptWatchers(sessionId));
  ipcMain.handle(IPC.SESSION_FILES, (_, sessionId: string) => listSessionFiles(sessionId));
  ipcMain.handle(IPC.SESSION_FILE_READ, (_, sessionId: string, path: string) =>
    readSessionFile(sessionId, path),
  );
  ipcMain.handle(IPC.SESSION_FILES_WATCH_START, (event, sessionId: string) => {
    const key = `${event.sender.id}:${sessionId}`;
    const existing = sessionFileWatchers.get(key);
    if (existing) {
      existing.count += 1;
      return;
    }
    const stop = watchSessionFiles(sessionId, () => {
      if (event.sender.isDestroyed()) return;
      event.sender.send(IPC.SESSION_FILES_CHANGED, { sessionId });
    });
    sessionFileWatchers.set(key, { stop, count: 1 });
    const sender = event.sender;
    if (sessionFileSenders.has(sender.id)) return;
    sessionFileSenders.add(sender.id);
    const senderId = sender.id;
    sender.on("did-start-navigation", (details) => {
      if (details.isMainFrame && !details.isSameDocument) stopSessionFileWatchersFor(senderId);
    });
    sender.once("destroyed", () => {
      stopSessionFileWatchersFor(senderId);
      sessionFileSenders.delete(senderId);
    });
  });
  ipcMain.handle(IPC.SESSION_FILES_WATCH_STOP, (event, sessionId: string) => {
    const key = `${event.sender.id}:${sessionId}`;
    const entry = sessionFileWatchers.get(key);
    if (!entry) return;
    entry.count -= 1;
    if (entry.count > 0) return;
    entry.stop();
    sessionFileWatchers.delete(key);
  });
}

function registerSavedAgentIPC(): void {
  const changed = () => sendToWindows(IPC.SAVED_AGENTS_CHANGED);
  ipcMain.handle(IPC.SAVED_AGENT_GET_ALL, () => savedAgentRepo.getAll());
  ipcMain.handle(IPC.SAVED_AGENT_CREATE, (_, input: CreateSavedAgentInput) => {
    const agent = savedAgentRepo.create(input);
    changed();
    return agent;
  });
  ipcMain.handle(IPC.SAVED_AGENT_UPDATE, (_, id: string, input: UpdateSavedAgentInput) => {
    const agent = savedAgentRepo.update(id, input);
    changed();
    refreshAllAgentSpawns();
    return agent;
  });
  ipcMain.handle(IPC.SAVED_AGENT_DELETE, (_, id: string) => {
    savedAgentRepo.remove(id);
    changed();
    rescheduleAgent(id);
  });
  ipcMain.handle(IPC.SAVED_AGENT_REORDER, (_, workspaceId: string, orderedIds: string[]) => {
    savedAgentRepo.reorder(workspaceId, orderedIds);
    changed();
  });
  ipcMain.handle(IPC.SAVED_AGENT_RUN, (_, input: RunSavedAgentInput) => runSavedAgent(input));
  ipcMain.handle(IPC.SAVED_AGENT_INTERVIEW, (_, workspaceId: string) =>
    startAgentInterview(workspaceId),
  );
  ipcMain.handle(IPC.SAVED_AGENT_FROM_CHAT, (_, sessionId: string) =>
    draftAgentFromChat(sessionId),
  );
  ipcMain.handle(IPC.SCHEDULE_GET_ALL, () => agentScheduleRepo.getAll());
  ipcMain.handle(IPC.SCHEDULE_SAVE, (_, agentId: string, schedules: AgentScheduleInput[]) => {
    const before = agentScheduleRepo.getByAgent(agentId);
    agentScheduleRepo.replaceForAgent(agentId, schedules);
    rescheduleAgent(agentId, before);
    return agentScheduleRepo.getByAgent(agentId);
  });
  ipcMain.handle(IPC.SCHEDULE_RUN_NOW, (_, scheduleId: string) => runScheduleNow(scheduleId));
}

function registerMemoryIPC(): void {
  ipcMain.handle(IPC.MEMORY_STATUS, () => memoryStatus());
  ipcMain.handle(IPC.MEMORY_SETUP, () => setupMemory());
  ipcMain.handle(IPC.MEMORY_SET_ENABLED, (_, enabled: boolean) => setMemoryEnabled(enabled));
  ipcMain.handle(IPC.MEMORY_SET_OWN, (_, on: boolean) => setClaudeOwnMemory(on));
  ipcMain.handle(IPC.MEMORY_PROJECT_SET, (_, projectId: string, on: boolean) =>
    setProjectMemory(projectId, on),
  );
  ipcMain.handle(IPC.MEMORY_WORKSPACE_SET, (_, workspaceId: string, on: boolean) =>
    setWorkspaceMemory(workspaceId, on),
  );
  ipcMain.handle(IPC.MEMORY_SEARCH, (_, query: string, scope?: MemoryScope) =>
    searchMemory(query, scope),
  );
  ipcMain.handle(IPC.MEMORY_GET, (_, ref: MemoryRef) => getMemory(ref));
  ipcMain.handle(IPC.MEMORY_FORGET, (_, ref: MemoryRef) => forgetMemory(ref));
  ipcMain.handle(IPC.MEMORY_OPEN_FOLDER, (_, name?: string) => openMemoryFolder(name));
  ipcMain.handle(IPC.MEMORY_EVENTS, (_, sessionId: string) => memoryEvents(sessionId));
}

function registerNexIPC(): void {
  ipcMain.handle(IPC.NEX_MCP_STATUS, () => nexMcpStatus());
  ipcMain.on(IPC.BROWSER_ATTACH, (_, sessionId: string, contentsId: number) =>
    attachPanel(sessionId, contentsId),
  );
  ipcMain.on(IPC.BROWSER_DETACH, (_, sessionId: string, contentsId: number) =>
    detachPanel(sessionId, contentsId),
  );
  ipcMain.handle(IPC.BROWSER_SCREENSHOT, (_, sessionId: string) => savePanelScreenshot(sessionId));
  ipcMain.handle(IPC.BROWSER_CLEAR_DATA, () => clearBrowsingData());
}

function registerBackgroundIPC(): void {
  ipcMain.handle(IPC.APP_BACKGROUND_APPLY, () => applyBackgroundPreferences());
}
