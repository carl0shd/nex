import { useState, type ReactNode } from "react";
import { FileDiff, GitBranch } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { Spinner } from "@/components/atoms/spinner";
import type { ChangedFile } from "@/components/changes/diff-file";
import { DiffList, type DiffSelection } from "@/components/changes/diff-list";
import { NoChanges } from "@/components/changes/no-changes";
import { SelectionAsk } from "@/components/changes/selection-ask";
import { AskField } from "@/components/mobile/ask-field";
import { DiffStat } from "@/components/task/task-tab-bar";
import { rangeLabel } from "@/lib/diff-range";
import { touchSelection } from "@/lib/touch-diff-selection";

const EXPANDED_AT_FIRST = 5;

export type PushState =
  | { kind: "loading" }
  | { kind: "noBranch" }
  | { kind: "pushed" }
  | { kind: "unpushed"; commits: number; onOrigin: boolean };

function pushLabel(state: PushState): string {
  if (state.kind === "loading") return "Checking the branch…";
  if (state.kind === "noBranch") return "No branch to push";
  if (state.kind === "pushed") return "Pushed";
  if (!state.onOrigin) return "Not pushed yet";
  return state.commits === 1 ? "1 commit not pushed" : `${state.commits} commits not pushed`;
}

function SummaryRow({
  icon,
  children,
  trailing,
}: {
  icon: ReactNode;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-center gap-2.5 px-3.5 text-md text-ink">
      <span className="flex shrink-0 text-ink-3">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
    </div>
  );
}

function totals(files: readonly ChangedFile[]) {
  return files.reduce(
    (sum, file) => ({ added: sum.added + file.added, removed: sum.removed + file.removed }),
    { added: 0, removed: 0 },
  );
}

export function MobileChanges({
  files,
  push,
  pushing,
  onPush,
  onAsk,
}: {
  files: readonly ChangedFile[];
  push: PushState;
  pushing: boolean;
  onPush: () => void;
  onAsk: (question: string, lines?: string, text?: string) => void;
}) {
  const firstPaths = () => files.slice(0, EXPANDED_AT_FIRST).map((file) => file.path);
  const [expanded, setExpanded] = useState<string[]>(firstPaths);
  const [seeded, setSeeded] = useState(files.length > 0);
  if (!seeded && files.length > 0) {
    setSeeded(true);
    setExpanded(firstPaths());
  }
  const [selection, setSelection] = useState<DiffSelection | null>(null);
  const label = selection ? rangeLabel(selection.path, selection.range) : null;
  const sum = totals(files);
  const canPush = push.kind === "unpushed";
  const toggle = (path: string) =>
    setExpanded((paths) =>
      paths.includes(path) ? paths.filter((item) => item !== path) : [...paths, path],
    );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {(files.length > 0 || canPush) && (
        <div className="mx-3 mt-2 shrink-0 divide-y divide-line-soft rounded-panel bg-surface">
          <SummaryRow
            icon={<FileDiff width={16} height={16} strokeWidth={2} />}
            trailing={<DiffStat {...sum} className="text-sm" />}
          >
            {files.length === 1 ? "1 file changed" : `${files.length} files changed`}
          </SummaryRow>
          <SummaryRow
            icon={<GitBranch width={16} height={16} strokeWidth={2} />}
            trailing={
              canPush && (
                <Button variant="primary" size="sm" disabled={pushing} onClick={onPush}>
                  {pushing ? <Spinner className="border-t-on-accent" /> : "Push"}
                </Button>
              )
            }
          >
            {pushLabel(push)}
          </SummaryRow>
        </div>
      )}
      {files.length === 0 ? (
        <NoChanges />
      ) : (
        <DiffList
          files={files}
          expanded={expanded}
          onToggle={toggle}
          layout="unified"
          selection={selection}
          onSelectionChange={(next) => setSelection((prev) => touchSelection(prev, next))}
          className="min-h-0 flex-1 px-3 pt-2"
        />
      )}
      <div className="shrink-0 px-3 pt-2 pb-2">
        {label ? (
          <SelectionAsk
            label={label}
            className="h-[52px] pl-3"
            onSend={(question) => {
              onAsk(question, label, selection?.text);
              setSelection(null);
            }}
            onCancel={() => setSelection(null)}
          />
        ) : (
          <AskField placeholder="Ask about these changes" onSend={(question) => onAsk(question)} />
        )}
      </div>
    </div>
  );
}
