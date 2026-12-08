import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useHotkey, useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";
import { useShallow } from "zustand/react/shallow";
import type { SessionFile } from "@native/chats/types";
import type { Session } from "@native/db/types";
import { AppTaskBrowser, type BrowserOpenRequest } from "@/components/browser/app-task-browser";
import type { ChangedFile } from "@/components/changes/diff-file";
import { AppEnvBanner } from "@/components/environment/app-task-environment";
import { AppSessionFiles } from "@/components/files/app-session-files";
import { relativeTo } from "@/components/files/file-kind";
import { AppSessionStrip } from "@/components/session/app-session-strip";
import { appShortName } from "@/components/settings/settings-values";
import { AppTaskAgent, type AgentHandle } from "@/components/task/app-task-agent";
import { AppTaskNotes } from "@/components/task/app-task-notes";
import { AppQuickCommands } from "@/components/task/app-quick-commands";
import { AppTaskShell } from "@/components/task/app-task-shell";
import type { TaskStatus } from "@/components/task/task-header";
import { DockChanges } from "@/components/task-view/dock-changes";
import { ExpandedTaskView, TaskChat } from "@/components/task-view/expanded-task-view";
import { useTaskCost } from "@/hooks/use-usage-summary";
import { formatUsd } from "@/lib/usage";
import { ChatMeta, TaskMeta, type ParentLink } from "@/components/task-view/session-meta";
import { TaskDock } from "@/components/task-view/task-dock";
import { TaskViewHeader } from "@/components/task-view/task-view-header";
import { OPEN_OVERLAY } from "@/components/task-view/use-focus-hotkey";
import { useOpenWithApps } from "@/hooks/use-open-with-apps";
import { useSessionFiles } from "@/hooks/use-session-files";
import { useStartBranch } from "@/hooks/use-start-branch";
import { useWorktreeChanges, useWorktreeTooLarge } from "@/hooks/use-worktree-changes";
import { rangeHotkeys } from "@/lib/app-shortcuts";
import { dockFor, dockTab, dockTabsFor, type DockTab } from "@/lib/dock";
import { notifyCompact } from "@/lib/notify";
import { isAutomatic, sessionPlace, wasConversation } from "@/lib/session-place";
import { growFromCard, shrinkToCard } from "@/lib/view-morph";
import { prefillTerminal } from "@/lib/terminal-prefill";
import { isTypingText } from "@/lib/typing";
import { useAgentDialogStore } from "@/stores/agent-dialog.store";
import { useCloseTaskStore } from "@/stores/close-task.store";
import { usePermissionStore } from "@/stores/permission.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { usePreferencesStore } from "@/stores/preferences.store";
import { useAgentBrowserStore } from "@/stores/agent-browser.store";
import { useFocusMorphStore } from "@/stores/focus-morph.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const STATUS: Record<"idle" | "running" | "waiting", TaskStatus> = {
  idle: "idle",
  running: "working",
  waiting: "waiting",
};

const NO_DIFF = { added: 0, removed: 0 };

const openPath = (path: string, app?: string) =>
  void (app ? window.api.openWith(app, path) : window.api.openInFinder(path)).then((opened) => {
    if (!opened) notifyCompact({ tone: "red", title: `Couldn’t open ${app ?? "Finder"}` });
  });

function diffTotals(files: readonly ChangedFile[]) {
  return files.reduce(
    (sum, file) => ({ added: sum.added + file.added, removed: sum.removed + file.removed }),
    { added: 0, removed: 0 },
  );
}

function useParentLink(parentId: string | null): ParentLink | null {
  const parent = useWorkspaceStore((s) =>
    parentId ? s.sessions.find((item) => item.id === parentId) : undefined,
  );
  const closed = useWorkspaceStore((s) =>
    parentId ? s.archivedChats.find((item) => item.id === parentId) : undefined,
  );
  const openFocus = useWorkspaceStore((s) => s.openFocus);
  const reopenChat = useWorkspaceStore((s) => s.reopenChat);
  if (!parentId) return null;
  if (parent) {
    return { title: parent.title || parent.name, closed: false, open: () => openFocus(parent.id) };
  }
  if (!closed) return { title: "another chat", closed: true };
  return {
    title: closed.title || closed.name,
    closed: true,
    open: () =>
      void reopenChat(closed.id)
        .then(() => openFocus(closed.id))
        .catch(() => notifyCompact({ tone: "red", title: "Couldn’t reopen the chat" })),
  };
}

function useFocusEscape(
  rootRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  onEscape: () => void,
) {
  useEffect(() => {
    const root = rootRef.current;
    if (root && !root.contains(document.activeElement)) root.focus({ preventScroll: true });
  }, [rootRef]);
  useHotkey(
    "Escape",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [role='dialog'], [role='menu']")) return;
      if (isTypingText(event.target) || document.querySelector(OPEN_OVERLAY)) return;
      setTimeout(() => {
        if (!event.defaultPrevented) onEscape();
      });
    },
    {
      target: rootRef,
      enabled,
      conflictBehavior: "allow",
      preventDefault: false,
      stopPropagation: false,
    },
  );
}

function ExpandedSession({
  session,
  changes,
  tooLarge,
  files,
}: {
  session: Session;
  changes: readonly ChangedFile[];
  tooLarge: boolean;
  files: readonly SessionFile[] | null;
}) {
  const sessionId = session.id;
  const chat = session.kind === "chat";
  const hasChanges = session.kind === "worktree";
  const place = useWorkspaceStore(
    useShallow((s) => {
      const found = sessionPlace(session, s);
      return { workspace: found?.workspace ?? null, project: found?.project ?? null };
    }),
  );
  const agent = useWorkspaceStore((s) =>
    s.terminals.find((item) => item.sessionId === sessionId && item.type === "agent"),
  );
  const asking = usePermissionStore((s) => s.requests.some((item) => item.sessionId === sessionId));
  const savedAgent = useSavedAgentsStore((s) =>
    session.savedAgentId ? s.agents.find((item) => item.id === session.savedAgentId) : undefined,
  );
  const parent = useParentLink(session.parentId);
  const hasFiles = (files?.length ?? 0) > 0;
  const dock = dockFor(
    session.kind,
    useWorkspaceStore((s) => s.dock[sessionId]),
    hasFiles,
  );
  const setDock = useWorkspaceStore((s) => s.setDock);
  const fileRequest = useWorkspaceStore((s) =>
    s.fileRequest?.sessionId === sessionId ? s.fileRequest : null,
  );
  const replyFocus = useWorkspaceStore((s) =>
    s.replyFocus?.sessionId === sessionId ? s.replyFocus : null,
  );
  const viewRequest = useWorkspaceStore((s) =>
    s.viewRequest?.sessionId === sessionId ? s.viewRequest : null,
  );
  const consumeReplyFocus = useWorkspaceStore((s) => s.consumeReplyFocus);
  const closeFocusNow = useWorkspaceStore((s) => s.closeFocus);
  const cost = useTaskCost(sessionId);
  const dockWidth = usePreferencesStore((s) => s.prefs.dockWidth);
  const setPref = usePreferencesStore((s) => s.setPref);
  const setClosing = useFocusMorphStore((s) => s.setClosing);
  const closeFocus = () => {
    setClosing(true);
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        shrinkToCard(sessionId, rootRef.current, () => {
          closeFocusNow();
          setClosing(false);
        }),
      ),
    );
  };
  const renameTask = useWorkspaceStore((s) => s.renameTask);
  const setTaskMinimized = useWorkspaceStore((s) => s.setTaskMinimized);
  const setAgentRunning = useWorkspaceStore((s) => s.setAgentRunning);
  const addShell = useWorkspaceStore((s) => s.addShell);
  const openEnvironmentLogs = useWorkspaceStore((s) => s.openEnvironmentLogs);
  const showCloseTask = useCloseTaskStore((s) => s.show);
  const { editor, terminal } = useOpenWithApps();
  const agentRef = useRef<AgentHandle>(null);
  const [shellFocus, setShellFocus] = useState<string>();
  const [browserRequest, setBrowserRequest] = useState<BrowserOpenRequest | null>(null);
  const agentOpen = useAgentBrowserStore((s) =>
    s.openRequest?.sessionId === sessionId ? s.openRequest : null,
  );
  const handledAgentOpen = useRef(agentOpen?.request ?? 0);
  useEffect(() => {
    if (!agentOpen || agentOpen.request === handledAgentOpen.current) return;
    handledAgentOpen.current = agentOpen.request;
    setBrowserRequest((current) => ({ url: agentOpen.url, request: (current?.request ?? 0) + 1 }));
  }, [agentOpen]);
  const tabs = dockTabsFor(session.kind, hasFiles).filter((tab) => agent || tab !== "shell");
  const activeTab = tabs.includes(dock.tab) ? dock.tab : (tabs[0] ?? dock.tab);
  const [browserMounted, setBrowserMounted] = useState(activeTab === "browser");
  if (dock.open && activeTab === "browser" && !browserMounted) setBrowserMounted(true);
  const full = dock.open && dock.expanded;
  const showTab = (tab: DockTab) =>
    setDock(sessionId, { open: true, tab: dockTab(session.kind, tab, hasFiles) });
  const showChat = () => {
    if (dock.expanded) setDock(sessionId, { expanded: false });
  };
  const focusReply = () => requestAnimationFrame(() => agentRef.current?.focusReply());
  const send = (message: string) => {
    setAgentRunning(sessionId, true);
    void window.api.agentSend(sessionId, message);
    showChat();
  };

  useEffect(() => {
    if (!replyFocus) return;
    if (replyFocus.insert) setDock(sessionId, { expanded: false });
    const frame = requestAnimationFrame(() => {
      agentRef.current?.focusReply(replyFocus.insert);
      consumeReplyFocus(replyFocus.request);
    });
    return () => cancelAnimationFrame(frame);
  }, [replyFocus, sessionId, setDock, consumeReplyFocus]);

  const handledView = useRef(viewRequest?.request ?? 0);
  useEffect(() => {
    if (!viewRequest || viewRequest.request === handledView.current) return;
    handledView.current = viewRequest.request;
    if (viewRequest.view === "agent") {
      setDock(sessionId, { expanded: false });
      requestAnimationFrame(() => agentRef.current?.focusReply());
      return;
    }
    setDock(sessionId, { open: true, tab: dockTab(session.kind, viewRequest.view, hasFiles) });
  }, [viewRequest, sessionId, session.kind, hasFiles, setDock]);

  useHotkeys(
    rangeHotkeys("views").map((hotkey, index) => ({
      hotkey: hotkey as Hotkey,
      callback: () => {
        const tab = tabs[index];
        if (tab) showTab(tab);
      },
    })),
  );

  const status: TaskStatus = asking ? "waiting" : STATUS[agent?.status ?? "idle"];
  const startBranch = useStartBranch(session, status !== "idle");
  const rootRef = useRef<HTMLElement>(null);
  useFocusEscape(rootRef, status === "idle", closeFocus);
  useLayoutEffect(() => growFromCard(sessionId, rootRef.current), [sessionId]);

  if (!place.workspace) return null;

  const openLogs = (service?: string) =>
    void openEnvironmentLogs(sessionId, service).then((id) => {
      if (!id) return;
      setShellFocus(id);
      showTab("shell");
    });
  const openInPanel = (url: string) => {
    setBrowserRequest((current) => ({ url, request: (current?.request ?? 0) + 1 }));
    showTab("browser");
  };

  const costLabel = cost === null ? undefined : formatUsd(cost);
  const agentMark = savedAgent
    ? { name: savedAgent.name, icon: savedAgent.icon, color: savedAgent.color }
    : null;
  const automatic = isAutomatic(session) ? (session.runLate ? "late" : "on-time") : undefined;
  const meta: ReactNode = chat ? (
    <ChatMeta
      workspace={place.workspace}
      project={place.project?.name ?? null}
      agent={agentMark}
      parent={parent}
      automatic={automatic}
      cost={costLabel}
    />
  ) : (
    <TaskMeta
      project={place.project?.name ?? place.workspace.name}
      branch={session.branch}
      base={session.baseBranch}
      agent={agentMark}
      parent={parent}
      automatic={automatic}
      cost={costLabel}
    />
  );

  const panel = (tab: DockTab, content: ReactNode) =>
    tabs.includes(tab) && (
      <div
        className={
          activeTab === tab
            ? "flex min-h-0 flex-1 flex-col"
            : "pointer-events-none invisible absolute inset-0 flex flex-col"
        }
      >
        {content}
      </div>
    );

  return (
    <ExpandedTaskView
      ref={rootRef}
      label={chat ? "Chat" : "Task"}
      dockOpen={dock.open}
      dockExpanded={dock.expanded}
      dockWidth={dockWidth}
      onDockWidthChange={(width) => setPref("dockWidth", width)}
      header={
        <TaskViewHeader
          title={session.title || session.name}
          status={status}
          meta={meta}
          kind={chat ? "chat" : "task"}
          chips={
            <AppSessionStrip
              sessionId={sessionId}
              onOpenInPanel={openInPanel}
              onLogs={() => openLogs()}
              inline
            />
          }
          tools={
            <AppQuickCommands
              size="md"
              sessionId={sessionId}
              onShowShell={(id) => {
                setShellFocus(id);
                showTab("shell");
              }}
            />
          }
          dockOpen={dock.open}
          onToggleDock={() => setDock(sessionId, { open: !dock.open })}
          actions={{
            onBack: closeFocus,
            onRename: (title) => void renameTask(sessionId, title),
            onMinimize: () => setTaskMinimized(sessionId, true),
            onClose: () => showCloseTask(sessionId),
            onOpenInFinder: () => openPath(session.worktreePath),
            openInEditor:
              !chat && editor
                ? { app: appShortName(editor), run: () => openPath(session.worktreePath, editor) }
                : undefined,
            openInTerminal: terminal
              ? { app: appShortName(terminal), run: () => openPath(session.worktreePath, terminal) }
              : undefined,
            onCopyBranch: session.branch
              ? () => {
                  void navigator.clipboard.writeText(session.branch);
                  notifyCompact({ tone: "green", title: "Branch name copied" });
                }
              : undefined,
            onSaveAsAgent:
              chat || wasConversation(session)
                ? () => useAgentDialogStore.getState().fromChat(sessionId)
                : undefined,
            startBranch,
          }}
        />
      }
      banner={
        !chat && (
          <AppEnvBanner sessionId={sessionId} onLogs={openLogs} onFix={agent ? send : undefined} />
        )
      }
      chat={
        <TaskChat>
          {agent ? (
            <AppTaskAgent
              ref={agentRef}
              sessionId={sessionId}
              terminalId={agent.id}
              cwd={session.worktreePath}
              branch={session.branch}
              base={session.baseBranch}
              working={status === "working"}
              focused={!full}
              changedFiles={changes}
              onViewChanges={hasChanges ? () => showTab("changes") : undefined}
              onOpenInTerminal={(command) =>
                void addShell(sessionId).then((id) => {
                  prefillTerminal(id, command);
                  setShellFocus(id);
                  showTab("shell");
                })
              }
            />
          ) : (
            <AppTaskShell sessionId={sessionId} focusId={shellFocus} />
          )}
        </TaskChat>
      }
      dock={
        <TaskDock
          tabs={tabs}
          tab={activeTab}
          onTabChange={(tab) => setDock(sessionId, { tab })}
          diff={hasChanges ? { ...diffTotals(changes), tooLarge } : NO_DIFF}
          fileCount={files?.length ?? null}
          expanded={dock.expanded}
          onExpandedChange={(expanded) => setDock(sessionId, { expanded })}
          onClose={() => {
            setDock(sessionId, { open: false, expanded: false });
            focusReply();
          }}
        >
          {panel(
            "changes",
            <DockChanges
              files={changes}
              base={session.baseBranch}
              full={dock.expanded}
              focusPath={
                fileRequest && {
                  path: relativeTo(session.worktreePath, fileRequest.path),
                  request: fileRequest.request,
                }
              }
              onAsk={
                agent
                  ? (question, lines, text) => {
                      const quoted = text?.trim() ? `\n\n\`\`\`\n${text.trim()}\n\`\`\`` : "";
                      send(`${lines}${quoted}\n\n${question}`);
                    }
                  : undefined
              }
            />,
          )}
          {panel(
            "files",
            <AppSessionFiles
              sessionId={sessionId}
              files={files}
              layout={dock.expanded ? "split" : "stack"}
            />,
          )}
          {browserMounted &&
            panel("browser", <AppTaskBrowser sessionId={sessionId} openRequest={browserRequest} />)}
          {activeTab === "shell" &&
            panel("shell", <AppTaskShell sessionId={sessionId} focusId={shellFocus} />)}
          {activeTab === "notes" &&
            panel(
              "notes",
              <AppTaskNotes
                sessionId={sessionId}
                onSendToClaude={
                  agent
                    ? (markdown) => {
                        void window.api.writeSessionNotes(sessionId, markdown);
                        send(
                          `Here are my notes for this ${chat ? "chat" : "task"}:\n\n${markdown}`,
                        );
                      }
                    : undefined
                }
              />,
            )}
        </TaskDock>
      }
    />
  );
}

function ExpandedConversation({ session }: { session: Session }) {
  const changesPath = session.kind === "worktree" ? session.worktreePath : "";
  const changes = useWorktreeChanges(changesPath, session.baseBranch);
  const tooLarge = useWorktreeTooLarge(changesPath, session.baseBranch);
  const files = useSessionFiles(session.id, session.kind === "chat" || wasConversation(session));
  return <ExpandedSession session={session} changes={changes} tooLarge={tooLarge} files={files} />;
}

export function AppExpandedTask({
  sessionId,
  overlay = false,
}: {
  sessionId: string;
  overlay?: boolean;
}) {
  const session = useWorkspaceStore((s) => s.sessions.find((item) => item.id === sessionId));
  if (!session) return null;
  return (
    <div className={overlay ? "absolute inset-0 z-10 flex" : "relative flex min-w-0 flex-1"}>
      <ExpandedConversation key={sessionId} session={session} />
    </div>
  );
}
