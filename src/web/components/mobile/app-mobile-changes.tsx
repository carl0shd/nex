import { useEffect, useState } from "react";
import type { ChangedFile } from "@/components/changes/diff-file";
import { MobileChanges, type PushState } from "@/components/mobile/mobile-changes";
import { notifyCompact } from "@/lib/notify";

function usePushState(sessionId: string, worktreePath: string, branch: string) {
  const [state, setState] = useState<PushState>({ kind: "loading" });
  const [reads, setReads] = useState(0);
  useEffect(() => {
    if (!branch) return;
    let cancelled = false;
    void window.api
      .unpushedCount(sessionId)
      .then(({ commits, onOrigin }) => {
        if (cancelled) return;
        setState(
          onOrigin && commits === 0 ? { kind: "pushed" } : { kind: "unpushed", commits, onOrigin },
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sessionId, branch, reads]);
  useEffect(
    () => window.api.watchWorktree(worktreePath, () => setReads((count) => count + 1)),
    [worktreePath],
  );
  return {
    state: branch ? state : ({ kind: "noBranch" } as const),
    refresh: () => setReads((count) => count + 1),
  };
}

export function AppMobileChanges({
  sessionId,
  worktreePath,
  branch,
  files,
  onAsk,
}: {
  sessionId: string;
  worktreePath: string;
  branch: string;
  files: readonly ChangedFile[];
  onAsk: (message: string) => void;
}) {
  const push = usePushState(sessionId, worktreePath, branch);
  const [pushing, setPushing] = useState(false);

  const runPush = async () => {
    setPushing(true);
    try {
      const result = await window.api.pushTask(sessionId);
      if (result.ok) notifyCompact({ tone: "green", title: `Pushed ${branch}` });
      else notifyCompact({ tone: "red", title: result.message });
    } catch {
      notifyCompact({ tone: "red", title: "Couldn’t push the branch" });
    } finally {
      setPushing(false);
      push.refresh();
    }
  };

  return (
    <MobileChanges
      files={files}
      push={push.state}
      pushing={pushing}
      onPush={() => void runPush()}
      onAsk={(question, lines, text) => {
        const quoted = text?.trim() ? `\n\n\`\`\`\n${text.trim()}\n\`\`\`` : "";
        onAsk(lines ? `${lines}${quoted}\n\n${question}` : question);
      }}
    />
  );
}
