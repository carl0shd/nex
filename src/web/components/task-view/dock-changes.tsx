import { useState } from "react";
import { GitPullRequest } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { SegmentedControl } from "@/components/atoms/segmented-control";
import { ChangedFileList } from "@/components/changes/changed-file-list";
import type { ChangedFile, DiffLayout } from "@/components/changes/diff-file";
import { DiffList, type DiffSelection } from "@/components/changes/diff-list";
import { NoChanges } from "@/components/changes/no-changes";
import { SelectionAsk } from "@/components/changes/selection-ask";
import { filesLabel, pickFile } from "@/components/files/file-kind";
import { DiffStat } from "@/components/task/task-tab-bar";
import { rangeLabel } from "@/lib/diff-range";
import { cn } from "@/lib/utils";
import { usePreferencesStore } from "@/stores/preferences.store";

const LAYOUTS: readonly DiffLayout[] = ["unified", "split"];
const LAYOUT_LABELS = { unified: "Unified", split: "Split" };

export function DockChanges({
  files,
  base,
  full,
  focusPath,
  onAsk,
  onCreatePullRequest,
}: {
  files: readonly ChangedFile[];
  base: string;
  full: boolean;
  focusPath: { path: string; request: number } | null;
  onAsk?: (question: string, lines: string, text?: string) => void;
  onCreatePullRequest?: () => void;
}) {
  const [layout, setLayout] = useState<DiffLayout>(
    () => usePreferencesStore.getState().prefs.diffView,
  );
  const [chosen, setChosen] = useState<{ path: string; after: number } | null>(null);
  const [collapsed, setCollapsed] = useState<readonly string[]>([]);
  const [selection, setSelection] = useState<DiffSelection | null>(null);
  const paths = files.map((file) => file.path);
  const requested =
    focusPath && (chosen?.after ?? -1) < focusPath.request && paths.includes(focusPath.path)
      ? focusPath.path
      : null;
  const selected = pickFile(paths, requested, chosen?.path ?? null);
  const file = files.find((item) => item.path === selected);
  const label = selection ? rangeLabel(selection.path, selection.range) : null;
  const totals = files.reduce(
    (sum, item) => ({ added: sum.added + item.added, removed: sum.removed + item.removed }),
    { added: 0, removed: 0 },
  );

  if (files.length === 0) return <NoChanges />;

  const select = (path: string) => {
    setChosen({ path, after: focusPath?.request ?? 0 });
    setCollapsed((current) => current.filter((item) => item !== path));
  };
  const list = (
    <ChangedFileList
      files={files}
      selected={selected ?? ""}
      onSelect={select}
      className={cn(
        "quiet-scroll overflow-y-auto",
        full ? "min-h-0 flex-1" : "max-h-[34%] shrink-0",
      )}
    />
  );
  const pullRequest = onCreatePullRequest && (
    <Button size="xs" onClick={onCreatePullRequest}>
      <GitPullRequest width={12} height={12} strokeWidth={2} />
      Create PR
    </Button>
  );
  const ask = label && (
    <SelectionAsk
      label={label}
      onSend={(question) => {
        onAsk?.(question, label, selection?.text);
        setSelection(null);
      }}
      onCancel={() => setSelection(null)}
      className={
        full
          ? "absolute bottom-4 left-1/2 w-[min(740px,calc(100%-48px))] -translate-x-1/2"
          : "absolute inset-x-3 bottom-3"
      }
    />
  );

  if (full) {
    return (
      <div className="flex min-h-0 flex-1 border-t border-line-soft">
        <nav
          aria-label="Changed files"
          className="flex w-[260px] shrink-0 flex-col gap-1 border-r border-line-soft px-2 py-2.5"
        >
          <span className="px-2.5 pb-1 text-xs text-ink-3 tabular-nums">
            {filesLabel(files.length)}
          </span>
          {list}
        </nav>
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-soft px-4">
            <span className="text-xs text-ink-3">{base ? `Since ${base}` : "Changes"}</span>
            <DiffStat {...totals} className="text-2xs" />
            <span className="ml-auto flex items-center gap-2">
              <SegmentedControl
                size="sm"
                options={LAYOUTS}
                value={layout}
                onChange={setLayout}
                labels={LAYOUT_LABELS}
              />
              {pullRequest}
            </span>
          </div>
          <DiffList
            files={files}
            expanded={paths.filter((path) => !collapsed.includes(path))}
            onToggle={(path) =>
              setCollapsed((current) =>
                current.includes(path)
                  ? current.filter((item) => item !== path)
                  : [...current, path],
              )
            }
            layout={layout}
            variant="panel"
            selection={selection}
            onSelectionChange={setSelection}
            scrollTo={selected}
            className="min-h-0 flex-1 px-3"
          />
          {ask}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-2 px-2.5 pt-1 pb-2.5">
      <div className="flex h-7 shrink-0 items-center gap-2 pl-1.5">
        <span className="text-xs text-ink-3 tabular-nums">{filesLabel(files.length)}</span>
        <DiffStat {...totals} className="text-2xs" />
        <span className="ml-auto">{pullRequest}</span>
      </div>
      {list}
      {file && (
        <DiffList
          files={[file]}
          expanded={[file.path]}
          layout="unified"
          selection={selection}
          onSelectionChange={setSelection}
          className="min-h-0 flex-1"
        />
      )}
      {ask}
    </div>
  );
}
