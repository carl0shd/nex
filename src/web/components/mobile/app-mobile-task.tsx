import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { ClaudeTile } from "@/components/atoms/agent-tile";
import { Tabs, type TabItem } from "@/components/atoms/tabs";
import { AppActionsSheet } from "@/components/mobile/app-actions-sheet";
import { AppMobileBrowser } from "@/components/mobile/app-mobile-browser";
import { AppMobileChanges } from "@/components/mobile/app-mobile-changes";
import { ConnectionBanner } from "@/components/mobile/connection-banner";
import { TaskScreenHeader } from "@/components/mobile/task-screen-header";
import { AppTaskAgent, type AgentHandle } from "@/components/task/app-task-agent";
import { AppTaskNotes } from "@/components/task/app-task-notes";
import type { TaskStatus } from "@/components/task/task-header";
import type { TaskView } from "@/components/task/task-tab-bar";
import { ChatMeta, TaskMeta, type ParentLink } from "@/components/task-view/session-meta";
import { useTaskCost } from "@/hooks/use-usage-summary";
import { useWorktreeChanges } from "@/hooks/use-worktree-changes";
import { isAutomatic, isChat, sessionPlace } from "@/lib/session-place";
import { runAwaitsUser } from "@/lib/sidebar-model";
import { formatUsd } from "@/lib/usage";
import { watchSessions } from "@/mobile/bridge";
import { usePermissionStore } from "@/stores/permission.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

type StoredView = Exclude<TaskView, "shell">;
type PhoneView = StoredView | "browser";

const STATUS: Record<"idle" | "running" | "waiting", TaskStatus> = {
  idle: "idle",
  running: "working",
  waiting: "waiting",
};

const NO_AGENT = "Open this task on your Mac to use its shell.";

function useWatchedSession(sessionId: string) {
  useEffect(() => {
    watchSessions([sessionId]);
    return () => watchSessions([]);
  }, [sessionId]);
  const seen = useRef<string | null>(null);
  const awaitsUser = useWorkspaceStore((s) => {
    const session = s.sessions.find((item) => item.id === sessionId);
    return session ? runAwaitsUser(session) : false;
  });
  useEffect(() => {
    if (!awaitsUser || seen.current === sessionId) return;
    seen.current = sessionId;
    void window.api.seeRun(sessionId).catch(() => {});
  }, [awaitsUser, sessionId]);
}

function useParentLink(parentId: string | null, open: (id: string) => void): ParentLink | null {
  const parent = useWorkspaceStore((s) =>
    parentId ? s.sessions.find((item) => item.id === parentId) : undefined,
  );
  if (!parentId) return null;
  if (!parent) return { title: "another chat", closed: true };
  return { title: parent.title || parent.name, closed: false, open: () => open(parent.id) };
}

function TabLabel({
  children,
  leading,
  trailing,
}: {
  children: string;
  leading?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <>
      {leading}
      {children}
      {trailing}
    </>
  );
}

export function AppMobileTask() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  useWatchedSession(id);
  const session = useWorkspaceStore((s) => s.sessions.find((item) => item.id === id));
  const place = useWorkspaceStore(
    useShallow((s) => {
      const found = session && sessionPlace(session, s);
      return { workspace: found?.workspace ?? null, project: found?.project ?? null };
    }),
  );
  const agent = useWorkspaceStore((s) =>
    s.terminals.find((item) => item.sessionId === id && item.type === "agent"),
  );
  const asking = usePermissionStore((s) => s.requests.some((item) => item.sessionId === id));
  const savedAgent = useSavedAgentsStore((s) =>
    session?.savedAgentId ? s.agents.find((item) => item.id === session.savedAgentId) : undefined,
  );
  const loaded = useWorkspaceStore((s) => s.loaded);
  const chosenView = useWorkspaceStore((s) => s.taskViews[id] ?? "agent");
  const setTaskView = useWorkspaceStore((s) => s.setTaskView);
  const setAgentRunning = useWorkspaceStore((s) => s.setAgentRunning);
  const cost = useTaskCost(id);
  const agentRef = useRef<AgentHandle>(null);
  const [browsing, setBrowsing] = useState(false);
  const [acting, setActing] = useState(false);
  const open = (sessionId: string) => navigate(`/task/${sessionId}`);
  const parent = useParentLink(session?.parentId ?? null, open);
  const chat = session ? isChat(session) : false;
  const files = useWorktreeChanges(
    chat ? "" : (session?.worktreePath ?? ""),
    session?.baseBranch ?? "",
  );

  useEffect(() => {
    if (loaded && !session) navigate("/", { replace: true });
  }, [loaded, session, navigate]);

  if (!session || !place.workspace) return null;

  const views: PhoneView[] = chat ? ["agent", "notes"] : ["agent", "changes", "browser", "notes"];
  const stored: PhoneView = views.find((item) => item === chosenView) ?? "agent";
  const view: PhoneView = browsing && !chat ? "browser" : stored;
  const setView = (next: PhoneView) => {
    setBrowsing(next === "browser");
    if (next !== "browser") setTaskView(id, next);
  };
  const status: TaskStatus = asking ? "waiting" : STATUS[agent?.status ?? "idle"];
  const added = files.reduce((sum, file) => sum + file.added, 0);
  const send = (message: string) => {
    setAgentRunning(id, true);
    void window.api.agentSend(id, message);
    setView("agent");
  };

  const tabs: TabItem<PhoneView>[] = views.map((value) => {
    if (value === "agent") {
      return {
        value,
        label: <TabLabel leading={<ClaudeTile size={16} />}>Agent</TabLabel>,
      };
    }
    if (value === "changes") {
      return {
        value,
        label: (
          <TabLabel
            trailing={added > 0 && <span className="text-green tabular-nums">+{added}</span>}
          >
            Changes
          </TabLabel>
        ),
      };
    }
    if (value === "browser") return { value, label: "Browser" };
    return { value, label: "Notes" };
  });

  const costLabel = cost === null ? undefined : formatUsd(cost);
  const meta = chat ? (
    <ChatMeta
      workspace={place.workspace}
      project={place.project?.name ?? null}
      agent={
        savedAgent
          ? { name: savedAgent.name, icon: savedAgent.icon, color: savedAgent.color }
          : null
      }
      parent={parent}
      automatic={isAutomatic(session) ? (session.runLate ? "late" : "on-time") : undefined}
      cost={costLabel}
    />
  ) : (
    <TaskMeta
      project={place.project?.name ?? place.workspace.name}
      branch={session.branch}
      base=""
      cost={costLabel}
    />
  );

  return (
    <div className="flex h-full flex-col pt-(--safe-top) pb-[max(var(--safe-bottom),var(--keyboard-inset))]">
      <ConnectionBanner />
      <TaskScreenHeader
        title={session.title || session.name}
        status={status}
        meta={meta}
        onBack={() => navigate("/")}
        onMore={() => setActing(true)}
        moreOpen={acting}
      />
      <Tabs
        items={tabs}
        value={view}
        onChange={setView}
        className="mx-3 mt-1 mb-1 *:h-9 *:flex-1 *:justify-center"
      />
      {view === "agent" &&
        (agent ? (
          <AppTaskAgent
            ref={agentRef}
            variant="phone"
            sessionId={id}
            terminalId={agent.id}
            cwd={session.worktreePath}
            branch={session.branch}
            base={session.baseBranch}
            working={status === "working"}
            focused
            changedFiles={files}
            onViewChanges={chat ? undefined : () => setView("changes")}
          />
        ) : (
          <p className="px-6 pt-16 text-center text-md text-ink-3">{NO_AGENT}</p>
        ))}
      {view === "changes" && (
        <AppMobileChanges
          sessionId={id}
          worktreePath={session.worktreePath}
          branch={session.branch}
          files={files}
          onAsk={send}
        />
      )}
      {view === "browser" && <AppMobileBrowser sessionId={id} />}
      {view === "notes" && (
        <AppTaskNotes
          sessionId={id}
          toolbar={false}
          contentClassName="pt-3 pr-5 pb-6 pl-8"
          onSendToClaude={
            agent
              ? (markdown) => {
                  void window.api.writeSessionNotes(id, markdown);
                  send(`Here are my notes for this task:\n\n${markdown}`);
                }
              : undefined
          }
        />
      )}
      <AppActionsSheet
        sessionId={id}
        open={acting}
        onOpenChange={setActing}
        status={status}
        meta={meta}
      />
    </div>
  );
}
