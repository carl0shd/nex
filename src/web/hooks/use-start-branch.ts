import type { Session } from "@native/db/types";
import { useIsGitProject } from "@/hooks/use-is-git-project";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { notifyCompact } from "@/lib/notify";
import { useBranchProgressStore } from "@/stores/branch-progress.store";

export interface StartBranchAction {
  run: () => void;
  disabled: boolean;
}

export function useStartBranch(
  session: Pick<Session, "id" | "kind" | "projectId"> | undefined,
  working: boolean,
): StartBranchAction | undefined {
  const chat = session?.kind === "chat";
  const isGit = useIsGitProject(chat ? session.projectId : null);
  const moving = useBranchProgressStore((s) => Boolean(session && s.steps[session.id]));
  if (!session || !chat || !isGit) return undefined;
  return {
    disabled: working || moving,
    run: () =>
      void window.api
        .startBranch(session.id)
        .catch((error: unknown) => notifyCompact({ tone: "red", title: ipcErrorMessage(error) })),
  };
}
