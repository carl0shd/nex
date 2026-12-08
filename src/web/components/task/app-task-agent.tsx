import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import type { AgentMessage } from "@native/agents/agent-runner";
import type { AgentSettings } from "@native/agents/agent-settings";
import { modeFromCli } from "@native/agents/cli-modes";
import type { McpServer } from "@native/agents/mcp-servers";
import type { PermissionRequest } from "@native/agents/permissions";
import { useHotkey } from "@tanstack/react-hotkeys";
import { AddServerDialog } from "@/components/composer/add-server-dialog";
import type { Attachment } from "@/components/composer/attachments";
import { Composer, type ComposerHandle } from "@/components/composer/composer";
import { Overlay } from "@/components/primitives/overlay";
import type { Effort } from "@/components/composer/effort";
import type { PermissionMode } from "@/components/composer/permission-menu";
import type { ChangedFile } from "@/components/changes/diff-file";
import { AgentConversation, type ConversationActions } from "@/components/task/agent-conversation";
import { PlanApproval } from "@/components/task/block-cards";
import { DropOverlay } from "@/components/composer/drop-overlay";
import { ImageViewer } from "@/components/task/image-viewer";
import { MarkdownText } from "@/components/task/markdown-text";
import { PermissionCard } from "@/components/task/permission-card";
import { QuestionCard, type Question } from "@/components/task/question-card";
import { TaskEmptyState } from "@/components/task/task-empty-state";
import { AppEnvStartStatus } from "@/components/environment/app-task-environment";
import type { ImageNames } from "@/components/task/user-message";
import { useAgentContext } from "@/hooks/use-agent-context";
import { clearAgentExit, useAgentLiveSelect } from "@/hooks/use-agent-live";
import { useFileDrop } from "@/hooks/use-file-drop";
import { usePassed } from "@/hooks/use-clock";
import { useOnline } from "@/hooks/use-online";
import { useTranscript } from "@/hooks/use-transcript";
import { useAgentTasks } from "@/hooks/use-agent-tasks";
import { useConversationInserts } from "@/hooks/use-conversation-inserts";
import { pendingMove } from "@/lib/conversation-inserts";
import { branchStepLabel } from "@/lib/start-work-step";
import { useBranchProgressStore } from "@/stores/branch-progress.store";
import { SubagentSheet } from "@/components/task/subagent-sheet";
import { mergeEntries, type LiveState } from "@/lib/agent-live";
import { connectorGroups } from "@/lib/connectors";
import { notifyCompact } from "@/lib/notify";
import { agentMessage, messageText } from "@/lib/agent-message";
import type { SlashCommand, WorktreeFile } from "@/lib/composer-pickers";
import { permissionPrompt, planTitle } from "@/lib/tool-display";
import { useAgentModels } from "@/hooks/use-agent-models";
import { useAlternativeAccount } from "@/hooks/use-alternative-account";
import { useTaskAccount } from "@/hooks/use-task-account";
import { AppAddAccount, type ReauthTarget } from "@/components/onboarding/app-add-account";
import { remindAtReset } from "@/lib/limit-reminders";
import { slashSettings } from "@/lib/slash-settings";
import { buildConversation, recentFiles } from "@/lib/transcript";
import { withoutImageMarkers } from "@/lib/user-message";
import { isLive, useTaskAttention } from "@/stores/attention.store";
import { useCloseTaskStore } from "@/stores/close-task.store";
import { usePermissionStore } from "@/stores/permission.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const SENDING_GRACE_MS = 10_000;
const INTERRUPTED_LABEL = "Interrupted by you";
const OWN_ESCAPE = "input:not([type='checkbox']), [role='dialog'], [role='menu']";
const OPEN_OVERLAY = "[role='dialog'], [role='menu'], [aria-modal='true']";
const ENDED_AFTER_MS = 24 * 60 * 60 * 1000;
const resumed = new Set<string>();
const RECOMMENDED = /\s*\(recommended\)\s*$/i;
const MODE_AFTER_PLAN: PermissionMode = "edits";
const KEEP_PLANNING = "Keep planning. I want to refine the plan before you start.";
const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const knownSettings = new Map<string, AgentSettings>();

interface QueuedMessage {
  id: string;
  text: string;
  content: Promise<AgentMessage>;
}

interface RawQuestion {
  question?: string;
  multiSelect?: boolean;
  options?: { label?: string; description?: string }[];
}

function questionsOf(request: PermissionRequest): Question[] {
  const raw = Array.isArray(request.input.questions)
    ? (request.input.questions as RawQuestion[])
    : [];
  return raw.map((question) => ({
    question: question.question ?? "",
    multiple: Boolean(question.multiSelect),
    options: (question.options ?? []).map((option) => {
      const label = option.label ?? "";
      const recommended = RECOMMENDED.test(label);
      return {
        value: label,
        label: label.replace(RECOMMENDED, ""),
        hint: [recommended && "Recommended", option.description].filter(Boolean).join(" · "),
      };
    }),
  }));
}

function joinMessages(contents: AgentMessage[]): AgentMessage {
  if (contents.every((content) => typeof content === "string")) return contents.join("\n\n");
  return contents.flatMap((content) =>
    typeof content === "string" ? [{ type: "text", text: content }] : content,
  );
}

function lastActivity(entries: readonly unknown[]): number | null {
  for (let index = entries.length - 1; index >= 0; index--) {
    const at = (entries[index] as { timestamp?: string }).timestamp;
    if (at) return Date.parse(at);
  }
  return null;
}

function planBody(plan: string): string {
  return plan.replace(/^#{1,3}\s+.+\n?/m, "").trim();
}

export interface AgentHandle {
  focusReply: (insert?: string) => void;
}

const selectEntries = (state: LiveState) => state.entries;
const selectExit = (state: LiveState) => state.exit;
const selectCompacting = (state: LiveState) => Boolean(state.compacting);
const selectPermissionMode = (state: LiveState) => state.permissionMode;
const selectSubagents = (state: LiveState) => state.subagents;
const manageConnectors = () =>
  void window.api.openExternalUrl("https://claude.ai/settings/connectors");
const pickFiles = async () =>
  (await window.api.pickFiles()).map((path) => ({ name: baseName(path), path }));

function useStableEvent<A extends unknown[], R>(handler: (...args: A) => R): (...args: A) => R {
  const latest = useRef(handler);
  useLayoutEffect(() => {
    latest.current = handler;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}

export function AppTaskAgent({
  sessionId,
  terminalId,
  cwd,
  branch,
  base,
  working,
  focused,
  changedFiles,
  onOpenInTerminal,
  onViewChanges,
  ref,
}: {
  ref?: Ref<AgentHandle>;
  focused: boolean;
  changedFiles: readonly Pick<ChangedFile, "path" | "status">[];
  sessionId: string;
  terminalId: string;
  cwd: string;
  branch: string;
  base: string;
  working: boolean;
  onOpenInTerminal?: (command: string) => void;
  onViewChanges?: () => void;
}) {
  const attention = useTaskAttention(sessionId);
  const onScreen = isLive(attention);
  const frozen = !onScreen;
  const transcript = useTranscript(terminalId, frozen);
  const agentTasks = useAgentTasks(sessionId);
  const inserts = useConversationInserts(sessionId);
  const branchStep = useBranchProgressStore((s) => s.steps[sessionId]);
  const moved = useBranchProgressStore((s) => s.moved[sessionId]);
  const tasksByCall = useMemo(
    () => Object.fromEntries(agentTasks.map((task) => [task.toolUseId, task])),
    [agentTasks],
  );
  const [subagent, setSubagent] = useState<{ toolUseId: string; title: string } | null>(null);
  const stopTask = useCallback(
    (taskId: string) => void window.api.stopAgentTask(sessionId, taskId),
    [sessionId],
  );
  const [settings, setSettings] = useState<AgentSettings | null>(
    () => knownSettings.get(sessionId) ?? null,
  );
  const [worktreeFiles, setWorktreeFiles] = useState<string[]>([]);
  const [commands, setCommands] = useState<SlashCommand[]>([]);
  const [servers, setServers] = useState<McpServer[]>([]);
  const [addingServer, setAddingServer] = useState(false);
  const loadServers = useCallback(
    () => void window.api.mcpStatus(sessionId).then(setServers),
    [sessionId],
  );
  const mcpRequest = useRef<Promise<McpServer[]> | null>(null);
  const fetchServers = useCallback(() => {
    mcpRequest.current ??= window.api
      .mcpStatus(sessionId)
      .then((next) => {
        if (next.length) setServers(next);
        return next;
      })
      .finally(() => {
        mcpRequest.current = null;
      });
    return mcpRequest.current;
  }, [sessionId]);
  const [busyServers, setBusyServers] = useState<ReadonlySet<string>>(new Set());
  const updateServer = useCallback((name: string, change: () => Promise<McpServer[]>) => {
    setBusyServers((current) => new Set([...current, name]));
    void change()
      .then(setServers)
      .finally(() =>
        setBusyServers((current) => new Set([...current].filter((item) => item !== name))),
      );
  }, []);
  const toggleServer = useCallback(
    (name: string, enabled: boolean) =>
      updateServer(name, () => window.api.mcpToggle(sessionId, name, enabled)),
    [sessionId, updateServer],
  );
  const retryServer = useStableEvent((name: string) =>
    updateServer(name, () =>
      servers.find((server) => server.name === name)?.status === "needs-auth"
        ? window.api.mcpSignIn(sessionId, name)
        : window.api.mcpReconnect(sessionId, name),
    ),
  );
  const removeServer = useCallback(
    (name: string) => updateServer(name, () => window.api.mcpRemove(sessionId, name)),
    [sessionId, updateServer],
  );
  const addServer = useCallback(() => setAddingServer(true), []);
  const connectors = useMemo(() => connectorGroups(servers, busyServers), [servers, busyServers]);
  const filesFor = useRef<string | null>(null);
  const loadWorktreeFiles = () => {
    if (filesFor.current === cwd) return;
    filesFor.current = cwd;
    void window.api
      .listWorktreeFiles(cwd)
      .then(
        (entries) =>
          filesFor.current === cwd &&
          setWorktreeFiles(
            entries.filter((entry) => entry.type === "file").map((entry) => entry.path),
          ),
      )
      .catch(() => {
        if (filesFor.current === cwd) filesFor.current = null;
      });
  };
  const loadWorktreeFilesNow = useRef(loadWorktreeFiles);
  useEffect(() => {
    loadWorktreeFilesNow.current = loadWorktreeFiles;
  });
  useEffect(() => {
    if (onScreen) loadWorktreeFilesNow.current();
  }, [onScreen, cwd]);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      void window.api.agentCommands(sessionId).then((next) => !cancelled && setCommands(next));
    const loadMcp = () =>
      void window.api.mcpStatus(sessionId).then((next) => !cancelled && setServers(next));
    load();
    const off = window.api.onAgentCommands((info) => {
      load();
      if (info.sessionId === sessionId) loadMcp();
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [sessionId]);
  useEffect(() => {
    if (focused) void window.api.agentWarm(sessionId);
  }, [focused, sessionId]);
  const [sent, setSent] = useState<
    { id: string; text: string; known: ReadonlySet<string>; at: number }[]
  >([]);
  const [queued, setQueued] = useState<QueuedMessage[]>([]);
  useEffect(() => {
    let cancelled = false;
    void window.api.getAgentSettings(sessionId).then((next) => {
      knownSettings.set(sessionId, next);
      if (!cancelled) setSettings(next);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);
  const liveEntries = useAgentLiveSelect(sessionId, selectEntries, frozen);
  const exit = useAgentLiveSelect(sessionId, selectExit, frozen);
  const busyCompacting = useAgentLiveSelect(sessionId, selectCompacting, frozen);
  const permissionMode = useAgentLiveSelect(sessionId, selectPermissionMode, frozen);
  const subagents = useAgentLiveSelect(sessionId, selectSubagents, frozen);
  const containerRef = useRef<HTMLDivElement>(null);
  const models = useAgentModels();
  const composerRef = useRef<ComposerHandle>(null);
  useImperativeHandle(ref, () => ({
    focusReply: (insert) => {
      composerRef.current?.focus();
      if (insert) composerRef.current?.insert(insert);
    },
  }));
  const [viewer, setViewer] = useState<{
    images: readonly string[];
    names: ImageNames;
    index: number;
  } | null>(null);
  const { dragging, dropHandlers } = useFileDrop((dropped) => composerRef.current?.attach(dropped));
  const runningSince = useWorkspaceStore((s) => s.runningSince[sessionId]);
  const setAgentRunning = useWorkspaceStore((s) => s.setAgentRunning);
  const showCloseTask = useCloseTaskStore((s) => s.show);
  const entries = useMemo(() => mergeEntries(transcript, liveEntries), [transcript, liveEntries]);
  const items = useMemo(() => buildConversation(entries), [entries]);
  const recent = useMemo(() => recentFiles(items, cwd), [items, cwd]);
  const files = useMemo<WorktreeFile[]>(() => {
    const status = new Map(changedFiles.map((file) => [file.path, file.status]));
    const known = new Set(worktreeFiles);
    const firstRecent = recent.filter((path) => known.has(path));
    const rest = worktreeFiles.filter((path) => !firstRecent.includes(path));
    return [
      ...firstRecent.map((path) => ({ path, status: status.get(path), recent: true })),
      ...rest.map((path) => ({ path, status: status.get(path) })),
    ];
  }, [worktreeFiles, changedFiles, recent]);
  const task = useWorkspaceStore((s) => s.sessions.find((item) => item.id === sessionId));
  const openTask = useWorkspaceStore((s) => s.openTask);
  const limited = items.some((item) => item.kind === "limit");
  const alternative = useAlternativeAccount(task?.accountId ?? null, limited);
  const signedOut = items.at(-1)?.kind === "signedOut";
  const taskAccount = useTaskAccount(task?.accountId ?? null, signedOut);
  const [signingIn, setSigningIn] = useState<ReauthTarget | null>(null);
  const contextUsage = useAgentContext(
    sessionId,
    focused,
    `${working}-${busyCompacting}-${items.length}`,
  );
  const context = contextUsage?.percent ?? null;
  const online = useOnline();
  const [, setOnlineCheck] = useState(0);
  const [resumedHere, setResumedHere] = useState(() => resumed.has(sessionId));
  const lastAt = lastActivity(entries);
  const ended = usePassed(lastAt === null ? null : lastAt + ENDED_AFTER_MS + 1);
  const endedAt = !resumedHere && ended ? lastAt : null;
  const resume = useCallback(() => {
    resumed.add(sessionId);
    setResumedHere(true);
  }, [sessionId]);
  const request = usePermissionStore((s) =>
    s.requests.find((item) => item.sessionId === sessionId),
  );
  const requestAnswering = usePermissionStore((s) =>
    request ? s.answering.includes(request.id) : false,
  );
  const answer = usePermissionStore((s) => s.answer);
  const questions = useMemo(
    () => (request?.tool === "AskUserQuestion" ? questionsOf(request) : null),
    [request],
  );
  const plan = request?.tool === "ExitPlanMode" ? String(request.input.plan ?? "") : null;
  const [picked, setPicked] = useState<{ requestId: string; answers: string[][] } | null>(null);
  const answers = picked && picked.requestId === request?.id ? picked.answers : [];
  const userItems = useMemo(() => items.filter((item) => item.kind === "user"), [items]);
  const promptHistory = useMemo(
    () =>
      userItems
        .map((item) => withoutImageMarkers(item.text))
        .filter((text, index, all) => text !== all[index - 1]),
    [userItems],
  );
  const arrived = (message: (typeof sent)[number]) =>
    userItems.some((item) => item.text === message.text && !message.known.has(item.id));
  const sending = useMemo(
    () =>
      sent.filter(
        (message) =>
          !userItems.some((item) => item.text === message.text && !message.known.has(item.id)),
      ),
    [sent, userItems],
  );
  useEffect(() => {
    if (working || sent.length === 0) return;
    const firstExpiry = Math.min(...sent.map((message) => message.at)) + SENDING_GRACE_MS;
    const timer = setTimeout(
      () =>
        setSent((current) =>
          current.filter((message) => Date.now() - message.at < SENDING_GRACE_MS),
        ),
      Math.max(0, firstExpiry - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [working, sent]);
  const prompt = request && permissionPrompt(request.tool, request.input, cwd);

  const showSending = (text: string) =>
    setSent((previous) => [
      ...previous.filter((message) => !arrived(message)),
      {
        id: crypto.randomUUID(),
        text,
        known: new Set(userItems.map((item) => item.id)),
        at: Date.now(),
      },
    ]);

  const busy = working || Boolean(request);
  const flush = () => {
    if (queued.length === 0) return;
    const batch = queued;
    void Promise.all(batch.map((message) => message.content)).then((contents) => {
      setQueued((current) => current.filter((message) => !batch.includes(message)));
      setAgentRunning(sessionId, true);
      showSending(batch.map((message) => message.text).join("\n\n"));
      void window.api.agentSend(sessionId, joinMessages(contents));
    });
  };
  const flushQueue = useRef(flush);
  useEffect(() => {
    flushQueue.current = flush;
  });
  useEffect(() => {
    if (!busy) flushQueue.current();
  }, [busy, queued.length]);

  const [interruptedAt, setInterruptedAt] = useState<number | null>(null);
  const interruptPending =
    interruptedAt !== null &&
    !items
      .slice(interruptedAt)
      .some((item) => item.kind === "divider" && INTERRUPTED_LABEL === item.label);
  const interrupt = useStableEvent((reason: "interrupt" | "stop" = "stop") => {
    if (working) setInterruptedAt(items.length);
    void window.api.agentInterrupt(sessionId, reason);
    setAgentRunning(sessionId, false);
  });
  const stop = useCallback(() => interrupt(), [interrupt]);
  const permission = request && !questions && plan === null ? request : null;
  useHotkey(
    "Escape",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(OWN_ESCAPE) || document.querySelector(OPEN_OVERLAY)) return;
      if (permission) {
        void answer(permission.id, { behavior: "deny" });
        return;
      }
      interrupt();
    },
    {
      enabled: focused && (working || busyCompacting || Boolean(permission)),
      conflictBehavior: "allow",
      preventDefault: false,
      stopPropagation: false,
    },
  );

  const changeSettings = (next: AgentSettings) => {
    knownSettings.set(sessionId, next);
    setSettings(next);
    void window.api.configureAgent(sessionId, next);
  };
  const answerQuestions = (response?: string) => {
    if (!request || !questions) return;
    const chosen = Object.fromEntries(
      questions.map((question, index) => [question.question, (answers[index] ?? []).join(", ")]),
    );
    void answer(request.id, {
      behavior: "allow",
      updatedInput: {
        ...request.input,
        answers: response ? {} : chosen,
        ...(response && { response }),
      },
    });
  };

  const sendNow = useCallback(() => interrupt("interrupt"), [interrupt]);
  const editQueued = useStableEvent((id: string) => {
    const message = queued.find((item) => item.id === id);
    setQueued((current) => current.filter((item) => item.id !== id));
    if (message) composerRef.current?.replace(message.text);
  });
  const cancelQueued = useCallback(
    (id: string) => setQueued((current) => current.filter((item) => item.id !== id)),
    [],
  );
  const openInTerminal = useStableEvent((command: string) => onOpenInTerminal?.(command));
  const viewChanges = useStableEvent(() => onViewChanges?.());
  const continueOnAlternative = useStableEvent(() => {
    if (!alternative) return;
    void window.api
      .switchAgentAccount(sessionId, alternative.id)
      .then(() => window.api.agentSend(sessionId, "Continue where you left off."));
  });
  const signInAgain = useStableEvent(() => {
    if (taskAccount) setSigningIn({ id: taskAccount.id, name: taskAccount.label });
  });
  const notifyAtReset = useStableEvent((at: Date) =>
    remindAtReset({ id: sessionId, title: task ? task.title || task.name : "Your task" }, at, () =>
      openTask(sessionId),
    ),
  );
  const compact = useCallback(() => void window.api.agentSend(sessionId, "/compact"), [sessionId]);
  const hasTerminal = Boolean(onOpenInTerminal);
  const hasChanges = Boolean(onViewChanges);
  const alternativeLabel = alternative?.label;
  const signInLabel = taskAccount?.label;
  const canLoadMcp = focused && !exit;
  const actions = useMemo<ConversationActions>(
    () => ({
      onOpenImages: (images, index, names) => setViewer({ images, names, index }),
      onRetryOnline: () => setOnlineCheck((count) => count + 1),
      onResume: () => {
        resume();
        composerRef.current?.focus();
      },
      onStartFresh: () => {
        resume();
        void window.api.agentSend(sessionId, "/clear");
      },
      onOpenInTerminal: hasTerminal ? openInTerminal : undefined,
      onOpenUrl: (url) => void window.api.openExternalUrl(url),
      onViewChanges: hasChanges ? viewChanges : undefined,
      onCompact: compact,
      onCloseTask: () => showCloseTask(sessionId),
      onRestart: () => {
        clearAgentExit(sessionId);
        void window.api.agentWarm(sessionId);
      },
      continueOn:
        alternativeLabel === undefined
          ? undefined
          : { account: alternativeLabel, run: continueOnAlternative },
      signIn: signInLabel === undefined ? undefined : { account: signInLabel, run: signInAgain },
      onStopTask: stopTask,
      onOpenSubagent: (toolUseId, title) => setSubagent({ toolUseId, title }),
      onLoadMcpServers: canLoadMcp ? fetchServers : undefined,
      mcp: { servers, busy: busyServers, onToggle: toggleServer, onRetry: retryServer },
      onNotifyAtReset: notifyAtReset,
    }),
    [
      sessionId,
      resume,
      hasTerminal,
      openInTerminal,
      hasChanges,
      viewChanges,
      compact,
      showCloseTask,
      alternativeLabel,
      continueOnAlternative,
      signInLabel,
      signInAgain,
      stopTask,
      canLoadMcp,
      fetchServers,
      servers,
      busyServers,
      toggleServer,
      retryServer,
      notifyAtReset,
    ],
  );
  const saveSettings = useCallback(
    (next: AgentSettings) => {
      knownSettings.set(sessionId, next);
      void window.api.configureAgent(sessionId, next);
    },
    [sessionId],
  );
  const submit = useStableEvent(
    ({ text, attachments }: { text: string; attachments: Attachment[] }) => {
      if (request && questions) {
        answerQuestions(text);
        return;
      }
      if (request) {
        void answer(request.id, { behavior: "deny", message: text });
        return;
      }
      const typedSetting = slashSettings(text, models);
      if (typedSetting) {
        const current = knownSettings.get(sessionId) ?? settings;
        if (current) changeSettings({ ...current, ...typedSetting });
        return;
      }
      clearAgentExit(sessionId);
      setInterruptedAt(null);
      if (endedAt !== null) resume();
      const isCommand = text.trimStart().startsWith("/");
      const content = agentMessage(text, attachments);
      if (working && !isCommand) {
        setQueued((current) => [
          ...current,
          { id: crypto.randomUUID(), text: messageText(text, attachments), content },
        ]);
        return;
      }
      if (!isCommand) {
        setAgentRunning(sessionId, true);
        showSending(messageText(text, attachments));
      }
      void content.then((message) => window.api.agentSend(sessionId, message));
    },
  );

  const footer = request ? (
    questions ? (
      <QuestionCard
        questions={questions}
        answers={answers}
        answering={requestAnswering}
        onChange={(index, values) => {
          const next = [...answers];
          next[index] = values;
          setPicked({ requestId: request.id, answers: next });
        }}
        onAnswer={() => answerQuestions()}
        onOther={() => composerRef.current?.focus()}
      />
    ) : plan !== null ? (
      <PlanApproval
        title={planTitle(plan)}
        answering={requestAnswering}
        onApprove={() => {
          void answer(request.id, { behavior: "allow" });
          if (settings) changeSettings({ ...settings, mode: MODE_AFTER_PLAN });
        }}
        onKeepPlanning={() => void answer(request.id, { behavior: "deny", message: KEEP_PLANNING })}
      >
        <MarkdownText text={planBody(plan)} />
      </PlanApproval>
    ) : (
      prompt && (
        <PermissionCard
          title={prompt.title}
          subject={prompt.subject}
          body={prompt.body}
          alwaysLabel={prompt.alwaysLabel}
          canRemember={request.canRemember}
          answering={requestAnswering}
          onAllow={() => void answer(request.id, { behavior: "allow" })}
          onAlwaysAllow={() => void answer(request.id, { behavior: "allow", remember: true })}
          onDeny={() => void answer(request.id, { behavior: "deny" })}
        />
      )
    )
  ) : undefined;

  const shownMove = pendingMove(items, moved);
  const empty =
    items.length === 0 &&
    !branchStep &&
    !shownMove &&
    !working &&
    !request &&
    sending.length === 0 &&
    queued.length === 0 &&
    !exit;

  return (
    <div
      ref={containerRef}
      {...dropHandlers}
      data-attention={attention}
      onFocusCapture={loadWorktreeFiles}
      className="relative flex min-h-0 flex-1 flex-col rounded-b-[inherit]"
    >
      {dragging && <DropOverlay images={dragging.images} files={dragging.files} />}
      {addingServer && (
        <Overlay fullWindow onClose={() => setAddingServer(false)}>
          <AddServerDialog
            onCancel={() => setAddingServer(false)}
            onAdd={async (server) => {
              setServers(await window.api.mcpAdd(sessionId, server));
              setAddingServer(false);
              notifyCompact({ tone: "green", title: `${server.name} added` });
            }}
          />
        </Overlay>
      )}
      {viewer && (
        <ImageViewer
          images={viewer.images}
          names={viewer.names}
          index={viewer.index}
          onIndexChange={(index) => setViewer({ ...viewer, index })}
          onClose={() => setViewer(null)}
        />
      )}
      {empty ? (
        <TaskEmptyState branch={branch} base={base}>
          <AppEnvStartStatus sessionId={sessionId} />
        </TaskEmptyState>
      ) : (
        <AgentConversation
          items={items}
          inserts={inserts}
          cwd={cwd}
          branch={branch}
          base={base}
          moved={shownMove}
          branchStep={branchStep ? branchStepLabel(branchStep) : null}
          working={working}
          sessionId={sessionId}
          frozen={frozen}
          thinkingSince={runningSince ?? null}
          subagents={subagents}
          tasks={tasksByCall}
          compacting={busyCompacting}
          interrupting={interruptPending}
          exit={exit}
          offline={!online}
          endedAt={endedAt}
          context={context}
          sending={sending}
          queued={queued}
          onQueuedSend={sendNow}
          onQueuedEdit={editQueued}
          onQueuedCancel={cancelQueued}
          actions={actions}
          searchable={focused}
          footer={footer}
        />
      )}
      {signingIn && (
        <AppAddAccount
          key={signingIn.id}
          reauth={signingIn}
          onClose={() => setSigningIn(null)}
          onAdded={() =>
            void window.api
              .switchAgentAccount(sessionId, signingIn.id)
              .then(() => window.api.agentSend(sessionId, "Continue where you left off."))
          }
        />
      )}
      {subagent && (
        <SubagentSheet
          terminalId={terminalId}
          toolUseId={subagent.toolUseId}
          title={subagent.title}
          task={tasksByCall[subagent.toolUseId]}
          cwd={cwd}
          branch={branch}
          base={base}
          onStop={() => {
            const task = tasksByCall[subagent.toolUseId];
            if (task) stopTask(task.id);
          }}
          onClose={() => setSubagent(null)}
        />
      )}
      {settings && (
        <Composer
          ref={composerRef}
          ownDrop={false}
          draftKey={sessionId}
          models={models}
          key={`${settings.model}-${settings.effort}`}
          defaultMode={
            ((permissionMode && modeFromCli(permissionMode)) || settings.mode) as PermissionMode
          }
          defaultModel={settings.model}
          defaultEffort={settings.effort as Effort}
          contextUsage={contextUsage}
          onCompact={compact}
          connectors={connectors}
          onConnectorsOpen={loadServers}
          onConnectorToggle={toggleServer}
          onConnectorRetry={retryServer}
          onConnectorRemove={removeServer}
          onAddServer={addServer}
          onManageConnectors={manageConnectors}
          typeToFocus={focused && !questions}
          history={promptHistory}
          onPickFiles={pickFiles}
          onSettingsChange={saveSettings}
          placeholder={
            questions
              ? "Or answer in your own words…"
              : request
                ? "Or tell Claude what to do instead…"
                : working
                  ? "Queue a message for Claude…"
                  : exit?.missingWorktree
                    ? "This task can't run anymore"
                    : exit
                      ? "Reply to restart Claude…"
                      : endedAt !== null
                        ? "Reply to resume…"
                        : items.length === 0
                          ? "Describe the task, @ a file, / for commands"
                          : "Reply to Claude…"
          }
          state={(working || busyCompacting) && !request ? "working" : "idle"}
          files={files}
          commands={commands}
          onSubmit={submit}
          onSendNow={working && !request ? sendNow : undefined}
          onStop={stop}
        />
      )}
    </div>
  );
}
