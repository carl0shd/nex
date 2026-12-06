import { useEffect, useMemo, useRef, useState } from "react";
import { useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";
import { rangeHotkeys } from "@/lib/app-shortcuts";
import { useShallow } from "zustand/react/shallow";
import { ChangesView } from "@/components/changes/changes-view";
import { relativeTo } from "@/components/files/file-kind";
import { AppEnvBanner, AppEnvButton } from "@/components/environment/app-task-environment";
import { ResizeHandle } from "@/components/primitives/resize-handle";
import { AppTaskAgent, type AgentHandle } from "@/components/task/app-task-agent";
import { useEmptyClick } from "@/hooks/use-empty-click";
import { AppTaskNotes } from "@/components/task/app-task-notes";
import { AppTaskShell } from "@/components/task/app-task-shell";
import { QuickCommandChips } from "@/components/task/quick-command-chips";
import { TaskCard } from "@/components/task/task-card";
import { TaskHeader, type TaskStatus } from "@/components/task/task-header";
import { TaskTabBar, type TaskView } from "@/components/task/task-tab-bar";
import { stripCardMaxWidth } from "@/lib/agent-strip";
import { prefillTerminal } from "@/lib/terminal-prefill";
import { useAddProjectStore } from "@/stores/add-project.store";
import { useWorktreeChanges } from "@/hooks/use-worktree-changes";
import { useTaskCost } from "@/hooks/use-usage-summary";
import { formatUsd } from "@/lib/usage";
import { useBackgroundCommands } from "@/hooks/use-background-commands";
import { useAgentTasks } from "@/hooks/use-agent-tasks";
import { useTerminalRuntimes } from "@/hooks/use-terminal-runtimes";
import { workspaceImageUrl } from "@/lib/workspace-image";
import { notifyCompact } from "@/lib/notify";
import { useCloseTaskStore } from "@/stores/close-task.store";
import { usePermissionStore } from "@/stores/permission.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { useOpenWithApps } from "@/hooks/use-open-with-apps";
import { appShortName } from "@/components/settings/settings-values";
import { workspaceIcon } from "@/lib/workspace-icons";
import { isAutomatic, isChat, sessionPlace } from "@/lib/session-place";
import { useAgentDialogStore } from "@/stores/agent-dialog.store";

const MIN_CARD_WIDTH = 600;

function openWith(app: string, path: string) {
  void window.api.openWith(app, path).then((opened) => {
    if (!opened) notifyCompact({ tone: "red", title: `Couldn’t open ${app}` });
  });
}

const TASK_VIEWS: TaskView[] = ["agent", "changes", "notes", "shell"];
const CHAT_VIEWS: TaskView[] = ["agent", "notes", "shell"];

function viewsFor(chat: boolean, hasAgent: boolean): TaskView[] {
  const views = chat ? CHAT_VIEWS : TASK_VIEWS;
  return hasAgent
    ? views
    : ["shell", ...views.filter((view) => view !== "agent" && view !== "shell")];
}

const STATUS: Record<"idle" | "running" | "waiting", TaskStatus> = {
  idle: "idle",
  running: "working",
  waiting: "waiting",
};

export function AppTaskCard({ sessionId }: { sessionId: string }) {
  const session = useWorkspaceStore((s) => s.sessions.find((item) => item.id === sessionId));
  const place = useWorkspaceStore(
    useShallow((s) => {
      const found = session && sessionPlace(session, s);
      return { project: found?.project ?? null, workspace: found?.workspace ?? null };
    }),
  );
  const { project, workspace } = place;
  const agent = useWorkspaceStore((s) =>
    s.terminals.find((item) => item.sessionId === sessionId && item.type === "agent"),
  );
  const focused = useWorkspaceStore((s) => s.activeTaskId === sessionId);
  const asking = usePermissionStore((s) => s.requests.some((item) => item.sessionId === sessionId));
  const cost = useTaskCost(sessionId);
  const selectTask = useWorkspaceStore((s) => s.selectTask);
  const renameTask = useWorkspaceStore((s) => s.renameTask);
  const setTaskWidth = useWorkspaceStore((s) => s.setTaskWidth);
  const { editor, terminal } = useOpenWithApps();
  const taskRef = useRef<HTMLElement>(null);
  const runQuickCommand = useWorkspaceStore((s) => s.runQuickCommand);
  const addShell = useWorkspaceStore((s) => s.addShell);
  const setAgentRunning = useWorkspaceStore((s) => s.setAgentRunning);
  const shells = useWorkspaceStore(
    useShallow((s) =>
      s.terminals.filter((item) => item.sessionId === sessionId && item.type === "shell"),
    ),
  );
  const closeTerminal = useWorkspaceStore((s) => s.closeTerminal);
  const openEnvironmentLogs = useWorkspaceStore((s) => s.openEnvironmentLogs);
  const editProject = useAddProjectStore((s) => s.edit);
  const showCloseTask = useCloseTaskStore((s) => s.show);
  const setTaskMinimized = useWorkspaceStore((s) => s.setTaskMinimized);
  const openFocus = useWorkspaceStore((s) => s.openFocus);
  const fromChat = useAgentDialogStore((s) => s.fromChat);
  const fileRequest = useWorkspaceStore((s) =>
    s.fileRequest?.sessionId === sessionId && s.fileRequest.diff ? s.fileRequest : null,
  );
  const chosenView = useWorkspaceStore((s) => s.taskViews[sessionId] ?? "agent");
  const setTaskView = useWorkspaceStore((s) => s.setTaskView);
  const consumeReplyFocus = useWorkspaceStore((s) => s.consumeReplyFocus);
  const setView = (next: TaskView) => setTaskView(sessionId, next);
  const chat = session ? isChat(session) : false;
  const tabOrder = viewsFor(chat, Boolean(agent));
  const view: TaskView = tabOrder.includes(chosenView) ? chosenView : tabOrder[0];
  useHotkeys(
    rangeHotkeys("views").map((hotkey, index) => ({
      hotkey: hotkey as Hotkey,
      callback: () => {
        const next = tabOrder[index];
        if (!next) return;
        setView(next);
        if (next === "agent") requestAnimationFrame(() => agentRef.current?.focusReply());
      },
    })),
    { enabled: focused },
  );
  const [shellFocus, setShellFocus] = useState<string>();
  const agentRef = useRef<AgentHandle>(null);
  const replyFocus = useWorkspaceStore((s) =>
    s.replyFocus?.sessionId === sessionId ? s.replyFocus : null,
  );
  useEffect(() => {
    if (!replyFocus) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      if (replyFocus.insert) setTaskView(sessionId, "agent");
      inner = requestAnimationFrame(() => {
        agentRef.current?.focusReply(replyFocus.insert);
        consumeReplyFocus(replyFocus.request);
      });
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [replyFocus, sessionId, setTaskView, consumeReplyFocus]);
  const focusReplyOnEmptyClick = useEmptyClick(() => agentRef.current?.focusReply());
  const files = useWorktreeChanges(
    chat ? "" : (session?.worktreePath ?? ""),
    session?.baseBranch ?? "",
  );
  const runtimes = useTerminalRuntimes();
  const backgroundCommands = useBackgroundCommands(sessionId);
  const agentTasks = useAgentTasks(sessionId);
  const claudeCommands = useMemo(
    () => [
      ...backgroundCommands,
      ...agentTasks
        .filter((task) => task.background && task.status === "running")
        .map((task) => ({
          id: task.id,
          command: "",
          description: task.description || task.name,
          startedAt: task.startedAt,
          kind: task.kind,
        })),
    ],
    [backgroundCommands, agentTasks],
  );

  if (!session || !workspace) return null;
  const quickCommands = chat ? [] : (project?.quickCommands ?? []);

  const openLogs = (service?: string) =>
    void openEnvironmentLogs(sessionId, service).then((id) => {
      if (!id) return;
      setShellFocus(id);
      setView("shell");
    });

  const status = asking ? "waiting" : STATUS[agent?.status ?? "idle"];
  const diff = files.reduce(
    (sum, file) => ({ added: sum.added + file.added, removed: sum.removed + file.removed }),
    { added: 0, removed: 0 },
  );

  return (
    <div
      className="relative flex h-full"
      onPointerDownCapture={() => selectTask(sessionId)}
      onClick={view === "agent" ? focusReplyOnEmptyClick : undefined}
    >
      <TaskCard
        state={status === "waiting" ? "waiting" : focused ? "focused" : "rest"}
        className="h-full"
        ref={taskRef}
        style={{
          width: Math.max(MIN_CARD_WIDTH, session.width),
          maxWidth: stripCardMaxWidth(MIN_CARD_WIDTH),
        }}
      >
        <TaskHeader
          title={session.title || session.name}
          project={project?.name ?? workspace.name}
          branch={session.branch || "no branch"}
          kind={chat ? "chat" : "task"}
          automatic={isAutomatic(session) ? (session.runLate ? "late" : "on-time") : undefined}
          workspace={{
            name: workspace.name,
            color: workspace.color,
            image: workspaceImageUrl(workspace.customImage),
            icon: workspaceIcon(workspace.icon),
          }}
          status={status}
          cost={cost === null ? undefined : formatUsd(cost)}
          actions={{
            onRename: (title) => void renameTask(sessionId, title),
            onOpenInFinder: () => void window.api.openInFinder(session.worktreePath),
            openInEditor:
              editor && !chat
                ? { app: appShortName(editor), run: () => openWith(editor, session.worktreePath) }
                : undefined,
            openInTerminal: terminal
              ? { app: appShortName(terminal), run: () => openWith(terminal, session.worktreePath) }
              : undefined,
            onCopyBranch: session.branch
              ? () => {
                  void navigator.clipboard.writeText(session.branch);
                  notifyCompact({ tone: "green", title: "Branch name copied" });
                }
              : undefined,
            onSaveAsAgent: chat ? () => fromChat(sessionId) : undefined,
            onExpand: () => openFocus(sessionId),
            onMinimize: () => setTaskMinimized(sessionId, true),
            onClose: () => showCloseTask(sessionId),
          }}
        />
        <TaskTabBar
          view={view}
          hasAgent={Boolean(agent)}
          onViewChange={(next) => {
            setView(next);
            if (next === "agent") requestAnimationFrame(() => agentRef.current?.focusReply());
          }}
          agentWaiting={status === "waiting"}
          hasChanges={!chat}
          diff={diff}
          trailing={
            <>
              {!chat && <AppEnvButton sessionId={sessionId} onLogs={openLogs} />}
              <QuickCommandChips
                commands={quickCommands.map((command) => {
                  const shell = shells.find((item) => item.name === command.name);
                  const runtime = shell && runtimes[shell.id];
                  return {
                    name: command.name,
                    command: command.command,
                    running: Boolean(shell),
                    port: runtime?.port,
                    startedAt: runtime?.startedAt,
                  };
                })}
                claudeCommands={claudeCommands}
                onStopClaude={(id) => void window.api.stopAgentTask(sessionId, id)}
                onOpenTerminal={(name) => {
                  const shell = shells.find((item) => item.name === name);
                  if (!shell) return;
                  setShellFocus(shell.id);
                  setView("shell");
                }}
                onStop={(name) => {
                  const shell = shells.find((item) => item.name === name);
                  if (shell) void closeTerminal(shell.id);
                }}
                onEdit={project && !chat ? () => editProject(project.id) : undefined}
                onRun={(name) => {
                  const command = quickCommands.find((item) => item.name === name);
                  if (!command) return;
                  void runQuickCommand(sessionId, command).then((id) => {
                    setShellFocus(id);
                    setView("shell");
                  });
                }}
              />
            </>
          }
        />
        <AppEnvBanner
          sessionId={sessionId}
          onLogs={openLogs}
          onFix={
            agent
              ? (message) => {
                  setAgentRunning(sessionId, true);
                  void window.api.agentSend(sessionId, message);
                  setView("agent");
                }
              : undefined
          }
        />
        {view === "agent" && agent && (
          <AppTaskAgent
            ref={agentRef}
            sessionId={sessionId}
            terminalId={agent.id}
            cwd={session.worktreePath}
            branch={session.branch}
            base={session.baseBranch}
            working={status === "working"}
            focused={focused}
            changedFiles={files}
            onViewChanges={chat ? undefined : () => setView("changes")}
            onOpenInTerminal={(command) =>
              void addShell(sessionId).then((id) => {
                prefillTerminal(id, command);
                setShellFocus(id);
                setView("shell");
              })
            }
          />
        )}
        {view === "changes" && (
          <ChangesView
            files={files}
            focusPath={
              fileRequest && {
                path: relativeTo(session.worktreePath, fileRequest.path),
                request: fileRequest.request,
              }
            }
            onAsk={(question, lines, text) => {
              const quoted = text?.trim() ? `\n\n\`\`\`\n${text.trim()}\n\`\`\`` : "";
              setAgentRunning(sessionId, true);
              void window.api.agentSend(sessionId, `${lines}${quoted}\n\n${question}`);
              setView("agent");
            }}
          />
        )}
        {view === "notes" && (
          <AppTaskNotes
            sessionId={sessionId}
            onSendToClaude={
              agent
                ? (markdown) => {
                    void window.api.writeSessionNotes(sessionId, markdown);
                    setAgentRunning(sessionId, true);
                    void window.api.agentSend(
                      sessionId,
                      `Here are my notes for this task:\n\n${markdown}`,
                    );
                    setView("agent");
                  }
                : undefined
            }
          />
        )}
        {view === "shell" && <AppTaskShell sessionId={sessionId} focusId={shellFocus} />}
      </TaskCard>
      <ResizeHandle
        width={Math.max(MIN_CARD_WIDTH, session.width)}
        min={MIN_CARD_WIDTH}
        measure={() => {
          const task = taskRef.current;
          if (!task) return { width: session.width, max: MIN_CARD_WIDTH };
          const max = parseFloat(getComputedStyle(task).maxWidth);
          return { width: task.offsetWidth, max: Number.isFinite(max) ? max : Infinity };
        }}
        onResize={(width) => {
          if (taskRef.current) taskRef.current.style.width = `${width}px`;
        }}
        onCommit={(width) => setTaskWidth(sessionId, width)}
        className="absolute inset-y-6 -right-2.5 w-2.5"
      />
    </div>
  );
}
