import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import type { AgentMessage } from "@native/agents/agent-runner";
import type { AgentSettings } from "@native/agents/agent-settings";
import { modeFromCli } from "@native/agents/cli-modes";
import type { McpServer } from "@native/agents/mcp-servers";
import type { PermissionRequest } from "@native/agents/permissions";
import { useHotkey } from "@tanstack/react-hotkeys";
import { AddServerDialog } from "@/components/composer/add-server-dialog";
import { Composer, type ComposerHandle } from "@/components/composer/composer";
import { Overlay } from "@/components/primitives/overlay";
import type { Effort } from "@/components/composer/effort";
import type { PermissionMode } from "@/components/composer/permission-menu";
import type { ChangedFile } from "@/components/changes/diff-file";
import { AgentConversation } from "@/components/task/agent-conversation";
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
import { clearAgentExit, useAgentLive } from "@/hooks/use-agent-live";
import { useFileDrop } from "@/hooks/use-file-drop";
import { useNow } from "@/hooks/use-now";
import { useOnline } from "@/hooks/use-online";
import { useTranscript } from "@/hooks/use-transcript";
import { useAgentTasks } from "@/hooks/use-agent-tasks";
import { useConversationInserts } from "@/hooks/use-conversation-inserts";
import { SubagentSheet } from "@/components/task/subagent-sheet";
import { mergeEntries, turnTokens } from "@/lib/agent-live";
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
  variant = "desktop",
  ref,
}: {
  ref?: Ref<AgentHandle>;
  variant?: "desktop" | "phone";
  focused: boolean;
  changedFiles: readonly ChangedFile[];
  sessionId: string;
  terminalId: string;
  cwd: string;
  branch: string;
  base: string;
  working: boolean;
  onOpenInTerminal?: (command: string) => void;
  onViewChanges?: () => void;
}) {
  const phone = variant === "phone";
  const transcript = useTranscript(terminalId);
  const agentTasks = useAgentTasks(sessionId);
  const inserts = useConversationInserts(sessionId);
  const tasksByCall = useMemo(
    () => Object.fromEntries(agentTasks.map((task) => [task.toolUseId, task])),
    [agentTasks],
  );
  const [subagent, setSubagent] = useState<{ toolUseId: string; title: string } | null>(null);
  const stopTask = (taskId: string) => void window.api.stopAgentTask(sessionId, taskId);
  const [settings, setSettings] = useState<AgentSettings | null>(
    () => knownSettings.get(sessionId) ?? null,
  );
  const [worktreeFiles, setWorktreeFiles] = useState<string[]>([]);
  const [commands, setCommands] = useState<SlashCommand[]>([]);
  const [servers, setServers] = useState<McpServer[]>([]);
  const [addingServer, setAddingServer] = useState(false);
  const loadServers = () => void window.api.mcpStatus(sessionId).then(setServers);
  const mcpRequest = useRef<Promise<McpServer[]> | null>(null);
  const fetchServers = () => {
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
  };
  const [busyServers, setBusyServers] = useState<ReadonlySet<string>>(new Set());
  const updateServer = (name: string, change: () => Promise<McpServer[]>) => {
    setBusyServers((current) => new Set([...current, name]));
    void change()
      .then(setServers)
      .finally(() =>
        setBusyServers((current) => new Set([...current].filter((item) => item !== name))),
      );
  };
  const toggleServer = (name: string, enabled: boolean) =>
    updateServer(name, () => window.api.mcpToggle(sessionId, name, enabled));
  const retryServer = (name: string) => {
    const needsAuth = servers.find((server) => server.name === name)?.status === "needs-auth";
    if (needsAuth && phone) {
      notifyCompact({ tone: "orange", title: `Sign in to ${name} on your Mac` });
      return;
    }
    updateServer(name, () =>
      needsAuth ? window.api.mcpSignIn(sessionId, name) : window.api.mcpReconnect(sessionId, name),
    );
  };
  useEffect(() => {
    let cancelled = false;
    void window.api
      .listWorktreeFiles(cwd)
      .then(
        (entries) =>
          !cancelled &&
          setWorktreeFiles(
            entries.filter((entry) => entry.type === "file").map((entry) => entry.path),
          ),
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cwd]);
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
  const live = useAgentLive(sessionId);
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
  const now = useNow(working ? 1000 : 5000);
  const thinkingSeconds = runningSince ? Math.max(0, Math.round((now - runningSince) / 1000)) : 0;
  const entries = useMemo(() => mergeEntries(transcript, live.entries), [transcript, live.entries]);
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
    `${working}-${Boolean(live.compacting)}-${items.length}`,
  );
  const context = contextUsage?.percent ?? null;
  const online = useOnline();
  const [, setOnlineCheck] = useState(0);
  const [resumedHere, setResumedHere] = useState(() => resumed.has(sessionId));
  const lastAt = lastActivity(entries);
  const endedAt = !resumedHere && lastAt !== null && now - lastAt > ENDED_AFTER_MS ? lastAt : null;
  const resume = () => {
    resumed.add(sessionId);
    setResumedHere(true);
  };
  const allRequests = usePermissionStore((s) => s.requests);
  const answering = usePermissionStore((s) => s.answering);
  const answer = usePermissionStore((s) => s.answer);
  const request = allRequests.find((item) => item.sessionId === sessionId);
  const questions = request?.tool === "AskUserQuestion" ? questionsOf(request) : null;
  const plan = request?.tool === "ExitPlanMode" ? String(request.input.plan ?? "") : null;
  const [picked, setPicked] = useState<{ requestId: string; answers: string[][] } | null>(null);
  const answers = picked && picked.requestId === request?.id ? picked.answers : [];
  const userItems = items.filter((item) => item.kind === "user");
  const promptHistory = userItems
    .map((item) => withoutImageMarkers(item.text))
    .filter((text, index, all) => text !== all[index - 1]);
  const arrived = (message: (typeof sent)[number]) =>
    userItems.some((item) => item.text === message.text && !message.known.has(item.id));
  const sending = sent.filter(
    (message) => !arrived(message) && (working || now - message.at < SENDING_GRACE_MS),
  );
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
  const interrupt = (reason: "interrupt" | "stop" = "stop") => {
    if (working) setInterruptedAt(items.length);
    void window.api.agentInterrupt(sessionId, reason);
    setAgentRunning(sessionId, false);
  };
  const busyCompacting = Boolean(live.compacting);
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

  const footer = request ? (
    questions ? (
      <QuestionCard
        size={phone ? "touch" : "default"}
        questions={questions}
        answers={answers}
        answering={answering.includes(request.id)}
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
        answering={answering.includes(request.id)}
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
          size={phone ? "touch" : "default"}
          title={prompt.title}
          subject={prompt.subject}
          alwaysLabel={prompt.alwaysLabel}
          canRemember={request.canRemember}
          answering={answering.includes(request.id)}
          onAllow={() => void answer(request.id, { behavior: "allow" })}
          onAlwaysAllow={() => void answer(request.id, { behavior: "allow", remember: true })}
          onDeny={() => void answer(request.id, { behavior: "deny" })}
        />
      )
    )
  ) : undefined;

  const empty =
    items.length === 0 &&
    !working &&
    !request &&
    sending.length === 0 &&
    queued.length === 0 &&
    !live.exit;

  return (
    <div
      ref={containerRef}
      {...dropHandlers}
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
          {!phone && <AppEnvStartStatus sessionId={sessionId} />}
        </TaskEmptyState>
      ) : (
        <AgentConversation
          items={items}
          inserts={inserts}
          cwd={cwd}
          branch={branch}
          base={base}
          working={working}
          thinkingSeconds={thinkingSeconds}
          thinkingTokens={turnTokens(live)}
          liveBlocks={live.blocks}
          subagents={live.subagents}
          tasks={tasksByCall}
          retry={live.retry}
          compacting={live.compacting}
          interrupting={interruptPending}
          exit={live.exit}
          offline={!online}
          endedAt={endedAt}
          context={context}
          sending={sending}
          queued={queued}
          onQueuedSend={() => interrupt("interrupt")}
          onQueuedEdit={(id) => {
            const message = queued.find((item) => item.id === id);
            setQueued((current) => current.filter((item) => item.id !== id));
            if (message) composerRef.current?.replace(message.text);
          }}
          onQueuedCancel={(id) => setQueued((current) => current.filter((item) => item.id !== id))}
          actions={{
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
            onOpenInTerminal: phone ? undefined : onOpenInTerminal,
            onOpenUrl: (url) => void window.api.openExternalUrl(url),
            onViewChanges,
            onCompact: () => void window.api.agentSend(sessionId, "/compact"),
            onCloseTask: phone ? undefined : () => showCloseTask(sessionId),
            onRestart: () => {
              clearAgentExit(sessionId);
              void window.api.agentWarm(sessionId);
            },
            continueOn:
              alternative && !phone
                ? {
                    account: alternative.label,
                    run: () =>
                      void window.api
                        .switchAgentAccount(sessionId, alternative.id)
                        .then(() =>
                          window.api.agentSend(sessionId, "Continue where you left off."),
                        ),
                  }
                : undefined,
            signIn:
              taskAccount && !phone
                ? {
                    account: taskAccount.label,
                    run: () => setSigningIn({ id: taskAccount.id, name: taskAccount.label }),
                  }
                : undefined,
            onStopTask: stopTask,
            onOpenSubagent: (toolUseId, title) => setSubagent({ toolUseId, title }),
            onLoadMcpServers: focused && !live.exit ? fetchServers : undefined,
            mcp: { servers, busy: busyServers, onToggle: toggleServer, onRetry: retryServer },
            onNotifyAtReset: (at) =>
              remindAtReset(
                { id: sessionId, title: task ? task.title || task.name : "Your task" },
                at,
                phone
                  ? () => useWorkspaceStore.setState({ activeTaskId: sessionId })
                  : () => openTask(sessionId),
              ),
          }}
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
            ((live.permissionMode && modeFromCli(live.permissionMode)) ||
              settings.mode) as PermissionMode
          }
          defaultModel={settings.model}
          defaultEffort={settings.effort as Effort}
          contextUsage={contextUsage}
          onCompact={() => void window.api.agentSend(sessionId, "/compact")}
          connectors={connectorGroups(servers, busyServers)}
          onConnectorsOpen={loadServers}
          onConnectorToggle={toggleServer}
          onConnectorRetry={retryServer}
          onConnectorRemove={
            phone
              ? undefined
              : (name) => updateServer(name, () => window.api.mcpRemove(sessionId, name))
          }
          onAddServer={phone ? undefined : () => setAddingServer(true)}
          onManageConnectors={() =>
            void window.api.openExternalUrl("https://claude.ai/settings/connectors")
          }
          typeToFocus={focused && !questions && !phone}
          history={promptHistory}
          dictate={!phone}
          submitOnEnter={!phone}
          photoPicker={phone}
          onPickFiles={
            phone
              ? undefined
              : async () =>
                  (await window.api.pickFiles()).map((path) => ({ name: baseName(path), path }))
          }
          onSettingsChange={(next) => {
            knownSettings.set(sessionId, next);
            void window.api.configureAgent(sessionId, next);
          }}
          placeholder={
            questions
              ? "Or answer in your own words…"
              : request
                ? "Or tell Claude what to do instead…"
                : working
                  ? "Queue a message for Claude…"
                  : live.exit?.missingWorktree
                    ? "This task can't run anymore"
                    : live.exit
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
          onSubmit={({ text, attachments }) => {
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
              changeSettings({ ...(knownSettings.get(sessionId) ?? settings), ...typedSetting });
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
          }}
          onStop={() => interrupt()}
        />
      )}
    </div>
  );
}
