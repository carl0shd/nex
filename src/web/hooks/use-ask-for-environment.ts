import type { TaskEnvState } from "@native/environments/types";
import { START_ENVIRONMENT_MESSAGE } from "@/lib/task-environment";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

export function useAskForEnvironment(
  sessionId: string,
  env: TaskEnvState | undefined,
): (() => void) | null {
  const onBranch = useWorkspaceStore(
    (s) => s.sessions.find((item) => item.id === sessionId)?.kind === "worktree",
  );
  const engineRunning = useEnvironmentsStore((s) => s.status?.engine.running ?? false);
  const setAgentRunning = useWorkspaceStore((s) => s.setAgentRunning);
  const off = onBranch && engineRunning && (!env || env.status === "none");
  if (!off) return null;
  return () => {
    setAgentRunning(sessionId, true);
    void window.api.agentSend(sessionId, START_ENVIRONMENT_MESSAGE);
  };
}
