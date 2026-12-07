import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useShallow } from "zustand/react/shallow";
import type { UnpushedCount } from "@native/git/ship-args";
import { ActionsSheet, type CommandRow } from "@/components/mobile/actions-sheet";
import type { TaskStatus } from "@/components/task/task-header";
import { useTerminalRuntimes } from "@/hooks/use-terminal-runtimes";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { commitsLabel, envControls } from "@/lib/mobile-actions";
import { notify, notifyCompact } from "@/lib/notify";
import { isChat, sessionPlace } from "@/lib/session-place";
import { useCloseTaskStore } from "@/stores/close-task.store";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const failed = (error: unknown) => notifyCompact({ tone: "red", title: ipcErrorMessage(error) });

function useUnpushed(sessionId: string, active: boolean) {
  const [count, setCount] = useState<UnpushedCount | null>(null);
  const [reads, setReads] = useState(0);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void window.api
      .unpushedCount(sessionId)
      .then((next) => !cancelled && setCount(next))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sessionId, active, reads]);
  return { count, refresh: () => setReads((value) => value + 1) };
}

function useCommandRows(sessionId: string): CommandRow[] {
  const quickCommands = useWorkspaceStore((s) => {
    const session = s.sessions.find((item) => item.id === sessionId);
    return session && !isChat(session)
      ? (sessionPlace(session, s)?.project?.quickCommands ?? null)
      : null;
  });
  const shells = useWorkspaceStore(
    useShallow((s) =>
      s.terminals.filter((item) => item.sessionId === sessionId && item.type === "shell"),
    ),
  );
  const runtimes = useTerminalRuntimes();
  return (quickCommands ?? []).map((command) => {
    const shell = shells.find((item) => item.name === command.name);
    return {
      name: command.name,
      running: Boolean(shell),
      port: (shell && runtimes[shell.id]?.port) ?? null,
    };
  });
}

export function AppActionsSheet({
  sessionId,
  open,
  onOpenChange,
  status,
  meta,
}: {
  sessionId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: TaskStatus;
  meta: ReactNode;
}) {
  const navigate = useNavigate();
  const session = useWorkspaceStore((s) => s.sessions.find((item) => item.id === sessionId));
  const renameTask = useWorkspaceStore((s) => s.renameTask);
  const setTaskMinimized = useWorkspaceStore((s) => s.setTaskMinimized);
  const turnEnvironmentOn = useWorkspaceStore((s) => s.turnEnvironmentOn);
  const env = useEnvironmentsStore((s) => s.tasks[sessionId]);
  const environmentsOn = useEnvironmentsStore((s) => s.status?.enabled ?? false);
  const startEnvironment = useEnvironmentsStore((s) => s.startTask);
  const pauseEnvironment = useEnvironmentsStore((s) => s.pauseTask);
  const restartEnvironment = useEnvironmentsStore((s) => s.restartTask);
  const hasEnvironment = useWorkspaceStore((s) => {
    const found = s.sessions.find((item) => item.id === sessionId);
    const project = found && sessionPlace(found, s)?.project;
    return (project?.environment?.services.length ?? 0) > 0;
  });
  const showClose = useCloseTaskStore((s) => s.show);
  const commands = useCommandRows(sessionId);
  const chat = session ? isChat(session) : true;
  const unpushed = useUnpushed(sessionId, open && !chat);
  const [pushing, setPushing] = useState(false);
  const [openingPullRequest, setOpeningPullRequest] = useState(false);

  if (!session) return null;
  const title = session.title || session.name;
  const configured = environmentsOn && hasEnvironment;
  const off = configured && session.envOff;
  const controls = chat ? null : envControls(env, { off, configured });
  const close = () => onOpenChange(false);

  const push = async () => {
    if (pushing) return;
    setPushing(true);
    try {
      const result = await window.api.pushTask(sessionId);
      if (result.ok) notifyCompact({ tone: "green", title: `Pushed ${session.branch}` });
      else notifyCompact({ tone: "red", title: result.message });
    } catch (error) {
      failed(error);
    } finally {
      setPushing(false);
      unpushed.refresh();
    }
  };

  const pullRequest = async () => {
    if (openingPullRequest) return;
    setOpeningPullRequest(true);
    try {
      const result = await window.api.createPullRequest(sessionId);
      if (!result.ok) return void notifyCompact({ tone: "red", title: result.message });
      close();
      notify({
        tone: "green",
        status: result.existed ? "Already open" : "Opened",
        meta: session.branch,
        title: result.existed ? "This branch already has a pull request" : "Pull request opened",
        actions: [
          {
            label: "Open",
            kind: "neutral",
            onClick: () => void window.api.openExternalUrl(result.url),
          },
        ],
      });
    } catch (error) {
      failed(error);
    } finally {
      setOpeningPullRequest(false);
      unpushed.refresh();
    }
  };

  const toggleCommand = (command: CommandRow) => {
    const action = command.running
      ? window.api.stopQuickCommand(sessionId, command.name)
      : window.api.runQuickCommand(sessionId, command.name);
    void action
      .then((result) => {
        notifyCompact(
          !result.ok
            ? { tone: "red", title: result.message }
            : command.running
              ? { tone: "neutral", title: `Stopped ${command.name}` }
              : { tone: "green", title: `Started ${command.name}` },
        );
      })
      .catch(failed);
  };

  const startEnv = () => {
    if (off) turnEnvironmentOn(sessionId);
    startEnvironment(sessionId);
    close();
  };

  return (
    <ActionsSheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      status={status}
      meta={meta}
      chat={chat}
      commits={commitsLabel(unpushed.count)}
      pushing={pushing}
      onPush={() => void push()}
      openingPullRequest={openingPullRequest}
      onPullRequest={() => void pullRequest()}
      commands={commands}
      onToggleCommand={toggleCommand}
      env={controls}
      onEnvStart={startEnv}
      onEnvPause={() => {
        pauseEnvironment(sessionId);
        close();
      }}
      onEnvRestart={(service) => {
        restartEnvironment(sessionId, service);
        close();
      }}
      onRename={(next) => {
        close();
        void renameTask(sessionId, next).catch(failed);
      }}
      onMinimize={() => {
        close();
        setTaskMinimized(sessionId, true);
        navigate("/");
      }}
      onClose={() => {
        close();
        showClose(sessionId);
      }}
    />
  );
}
