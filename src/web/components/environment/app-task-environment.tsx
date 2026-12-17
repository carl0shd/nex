import { useState } from "react";
import type { EnvLogSection, TaskEnvState } from "@native/environments/types";
import {
  EnvBannerSlot,
  type EnvBannerLog,
  type EnvBannerState,
} from "@/components/environment/env-banner";
import { EnvTaskButton } from "@/components/environment/env-menu";
import { EnvButton } from "@/components/task/env-button";
import { EnvStartStatus } from "@/components/environment/env-start-status";
import { useNow } from "@/hooks/use-now";
import { notifyCompact } from "@/lib/notify";
import {
  bannerState,
  envButtonLabel,
  envLogText,
  envProblemKey,
  envButtonState,
  hasContainers,
  mainAddress,
  menuServices,
  startStatus,
} from "@/lib/task-environment";
import { useAskForEnvironment } from "@/hooks/use-ask-for-environment";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const TICK_MS = 1000;

const openUrl = (url: string) => void window.api.openExternalUrl(url);

// `localhost:<port>` goes to the task Nex is viewing, so the task is viewed before the page asks.
function useOpenInTask(sessionId: string) {
  const selectTask = useWorkspaceStore((s) => s.selectTask);
  return (url: string) => {
    selectTask(sessionId);
    void window.api.viewTaskEnvironment(sessionId).then(() => openUrl(url));
  };
}

const useTaskEnvironment = (sessionId: string): TaskEnvState | undefined =>
  useEnvironmentsStore((s) => s.tasks[sessionId]);

export function AppEnvButton({
  sessionId,
  onLogs,
}: {
  sessionId: string;
  onLogs: (service?: string) => void;
}) {
  const env = useTaskEnvironment(sessionId);
  const startTask = useEnvironmentsStore((s) => s.startTask);
  const pauseTask = useEnvironmentsStore((s) => s.pauseTask);
  const restartTask = useEnvironmentsStore((s) => s.restartTask);
  const openInTask = useOpenInTask(sessionId);
  const ask = useAskForEnvironment(sessionId, env);
  const state = envButtonState(env);
  if (ask) return <EnvButton state="off" label="Start environment" onClick={ask} />;
  if (!env || !state) return null;
  const main = mainAddress(env);
  const paused = env.status === "paused";
  const containers = hasContainers(env);
  return (
    <EnvTaskButton
      state={state}
      label={envButtonLabel(env)}
      services={menuServices(env)}
      actions={{
        onOpenService: openInTask,
        onCopyService: (url) => {
          void navigator.clipboard.writeText(url);
          notifyCompact({ tone: "green", title: "Link copied" });
        },
        onCopyLink: main
          ? () => {
              void navigator.clipboard.writeText(main.url);
              notifyCompact({ tone: "green", title: "Link copied" });
            }
          : undefined,
        onOpenWindow: main ? () => openInTask(main.url) : undefined,
        ...(containers && {
          onRestart: () => restartTask(sessionId),
          onTogglePause: () => (paused ? void startTask(sessionId) : pauseTask(sessionId)),
          onLogs: () => onLogs(),
        }),
      }}
    />
  );
}

const IDLE_TICK_MS = 60_000;

export function AppEnvBanner({
  sessionId,
  onLogs,
  onFix,
}: {
  sessionId: string;
  onLogs: (service?: string) => void;
  onFix?: (message: string) => void;
}) {
  const env = useTaskEnvironment(sessionId);
  const startTask = useEnvironmentsStore((s) => s.startTask);
  const restartTask = useEnvironmentsStore((s) => s.restartTask);
  const now = useNow(env?.status === "starting" ? TICK_MS : IDLE_TICK_MS);
  const log = useFailureLog(sessionId, env, onLogs);
  const fix = onFix
    ? () =>
        void window.api.taskEnvironmentProblem(sessionId).then((message) => {
          if (message) onFix(message);
        })
    : undefined;
  return <EnvBannerSlot state={withActions(bannerState(env, now))} />;

  function withActions(state: EnvBannerState | null): EnvBannerState | null {
    if (!env || !state) return null;
    switch (state.kind) {
      case "paused":
        return { ...state, onResume: () => void startTask(sessionId) };
      case "down":
        return {
          ...state,
          log,
          onRestart: () => restartTask(sessionId, env.down?.service),
          onFix: fix,
        };
      case "failed":
        return {
          ...state,
          log,
          onRetry: () => restartTask(sessionId),
          onFix: fix,
        };
      default:
        return state;
    }
  }
}

function useFailureLog(
  sessionId: string,
  env: TaskEnvState | undefined,
  onLogs: (service?: string) => void,
): EnvBannerLog {
  const key = envProblemKey(env);
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [sections, setSections] = useState<EnvLogSection[] | null>(null);
  const open = key !== null && openFor === key;
  const down = env?.status === "down" ? env.down?.service : undefined;
  return {
    open,
    sections,
    onToggle: () => {
      if (open) return setOpenFor(null);
      setOpenFor(key);
      setSections(null);
      void window.api.taskEnvironmentFailureLog(sessionId).then(setSections);
    },
    onCopy: () => {
      if (!sections) return;
      void navigator.clipboard.writeText(envLogText(sections));
      notifyCompact({ tone: "green", title: "Log copied" });
    },
    onOpenShell: down ? () => onLogs(down) : undefined,
  };
}

export function AppEnvStartStatus({ sessionId }: { sessionId: string }) {
  const env = useTaskEnvironment(sessionId);
  const openInTask = useOpenInTask(sessionId);
  const ask = useAskForEnvironment(sessionId, env);
  if (ask) return <EnvStartStatus state={{ kind: "off", onStart: ask }} />;
  const state = startStatus(env);
  if (!state) return null;
  if (state.kind === "ready") return <EnvStartStatus state={{ ...state, onOpen: openInTask }} />;
  return <EnvStartStatus state={state} />;
}
