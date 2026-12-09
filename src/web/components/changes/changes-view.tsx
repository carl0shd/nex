import { useMemo, useState } from "react";
import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { IconButton } from "@/components/atoms/icon-button";
import { SegmentedControl } from "@/components/atoms/segmented-control";
import type { ChangedFile, DiffLayout } from "@/components/changes/diff-file";
import { NoChanges } from "@/components/changes/no-changes";
import { DiffList, type DiffSelection } from "@/components/changes/diff-list";
import { SelectionAsk } from "@/components/changes/selection-ask";
import { DiffStat } from "@/components/task/task-tab-bar";
import { usePreferencesStore } from "@/stores/preferences.store";
import { rangeLabel } from "@/lib/diff-range";
import { filesLabel } from "@/lib/file-paths";

const LAYOUTS: readonly DiffLayout[] = ["unified", "split"];
const FILE_PAGE = 100;

const pagesFor = (count: number) => Math.ceil(count / FILE_PAGE) * FILE_PAGE;
const LAYOUT_LABELS = { unified: "Unified", split: "Split" };

function totals(files: readonly ChangedFile[]) {
  return files.reduce(
    (sum, file) => ({ added: sum.added + file.added, removed: sum.removed + file.removed }),
    { added: 0, removed: 0 },
  );
}

function moreFilesLabel(hidden: number) {
  const next = Math.min(hidden, FILE_PAGE);
  const label = `Show ${next} more ${next === 1 ? "file" : "files"}`;
  return next === hidden ? label : `${label} · ${hidden} not shown`;
}

function useChanges(initiallyExpanded: string[]) {
  const [layout, setLayout] = useState<DiffLayout>(
    () => usePreferencesStore.getState().prefs.diffView,
  );
  const [expanded, setExpanded] = useState<string[]>(initiallyExpanded);
  const [selection, setSelection] = useState<DiffSelection | null>(null);
  const label = selection ? rangeLabel(selection.path, selection.range) : null;

  const toggle = (path: string) =>
    setExpanded((paths) =>
      paths.includes(path) ? paths.filter((item) => item !== path) : [...paths, path],
    );

  return {
    layout,
    setLayout,
    expanded,
    setExpanded,
    toggle,
    selection,
    setSelection,
    label,
    clearSelection: () => setSelection(null),
  };
}

function LayoutToggle({
  value,
  onChange,
}: {
  value: DiffLayout;
  onChange: (layout: DiffLayout) => void;
}) {
  return (
    <SegmentedControl
      size="sm"
      options={LAYOUTS}
      value={value}
      onChange={onChange}
      labels={LAYOUT_LABELS}
    />
  );
}

export function ChangesView({
  files,
  focusPath,
  onAsk,
  onOpenPanel,
  variant = "card",
}: {
  files: readonly ChangedFile[];
  focusPath?: { path: string; request: number } | null;
  onAsk?: (question: string, lines: string, text?: string) => void;
  onOpenPanel?: () => void;
  variant?: "card" | "panel";
}) {
  const changes = useChanges(
    files
      .slice(0, 1)
      .filter((file) => !file.omitted)
      .map((file) => file.path),
  );
  const [focused, setFocused] = useState<{ path: string; request: number } | null>(null);
  const [limit, setLimit] = useState(FILE_PAGE);
  const focusIndex = focusPath ? files.findIndex((file) => file.path === focusPath.path) : -1;
  if (focusPath && focusPath.request > (focused?.request ?? 0) && focusIndex !== -1) {
    setFocused(focusPath);
    if (focusIndex >= limit) setLimit(pagesFor(focusIndex + 1));
    if (!changes.expanded.includes(focusPath.path)) {
      changes.setExpanded([...changes.expanded, focusPath.path]);
    }
  }
  const shown = useMemo(() => files.slice(0, limit), [files, limit]);
  const hidden = files.length - shown.length;
  const sum = totals(files);
  if (files.length === 0) return <NoChanges />;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="flex h-[42px] shrink-0 items-center gap-2 pr-2.5 pl-4">
        <span className="text-xs text-ink-3 tabular-nums">{filesLabel(files.length)}</span>
        <DiffStat {...sum} className="text-2xs" />
        <span className="ml-auto flex items-center gap-0.5">
          <span className="mr-1">
            <LayoutToggle value={changes.layout} onChange={changes.setLayout} />
          </span>
          <IconButton size="sm" aria-label="Collapse all" onClick={() => changes.setExpanded([])}>
            <ChevronsDownUp width={13} height={13} strokeWidth={2} />
          </IconButton>
          {onOpenPanel && (
            <IconButton size="sm" aria-label="Open in focus" onClick={onOpenPanel}>
              <ChevronsUpDown width={13} height={13} strokeWidth={2} />
            </IconButton>
          )}
        </span>
      </div>
      <DiffList
        files={shown}
        expanded={changes.expanded}
        onToggle={changes.toggle}
        layout={changes.layout}
        variant={variant}
        selection={changes.selection}
        onSelectionChange={changes.setSelection}
        scrollTo={focused?.path ?? null}
        footer={
          hidden > 0 && (
            <div className="flex justify-center pt-2">
              <Button variant="quiet" size="sm" onClick={() => setLimit(limit + FILE_PAGE)}>
                {moreFilesLabel(hidden)}
              </Button>
            </div>
          )
        }
        className="min-h-0 flex-1 px-3"
      />
      {changes.label && (
        <SelectionAsk
          label={changes.label}
          onSend={(question) => {
            onAsk?.(question, changes.label ?? "", changes.selection?.text);
            changes.clearSelection();
          }}
          onCancel={changes.clearSelection}
          className="absolute inset-x-3 bottom-3"
        />
      )}
    </div>
  );
}
