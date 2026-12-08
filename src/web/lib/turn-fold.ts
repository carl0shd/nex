import { describeTool, formatDuration } from "@/lib/tool-display";
import type { ConversationItem, ToolCall } from "@/lib/transcript";

const NEX_TOOL = "mcp__nex__";
const ASKS_THE_USER = new Set(["AskUserQuestion", "ExitPlanMode"]);

export const opensTurn = (item: ConversationItem) => item.kind === "user" || item.kind === "moved";

export function responses(items: readonly ConversationItem[]): number[][] {
  const groups: number[][] = [];
  items.forEach((item, index) => {
    const current = groups.at(-1);
    const startsGroup = opensTurn(item) || !current || opensTurn(items[current[0]]);
    if (startsGroup) groups.push([index]);
    else current.push(index);
  });
  return groups;
}

export interface FoldSummary {
  steps: number;
  failed: number;
  durationMs: number | null;
}

export type HistoryRow =
  | { kind: "item"; key: string; group: number; index: number }
  | { kind: "fold"; key: string; group: number; indices: number[]; summary: FoldSummary };

export interface FoldOptions {
  cwd: string;
  enabled: boolean;
  liveGroup: number;
  runningCalls: ReadonlySet<string>;
}

const callsOf = (item: ConversationItem): readonly ToolCall[] =>
  item.kind === "tool"
    ? [item.call]
    : item.kind === "reads" || item.kind === "agents"
      ? item.calls
      : [];

function callStays(call: ToolCall, cwd: string, runningCalls: ReadonlySet<string>): boolean {
  return (
    call.name.startsWith(NEX_TOOL) ||
    ASKS_THE_USER.has(call.name) ||
    runningCalls.has(call.id) ||
    Boolean(describeTool(call, cwd).pullRequest)
  );
}

function folds(item: ConversationItem, cwd: string, runningCalls: ReadonlySet<string>): boolean {
  switch (item.kind) {
    case "text":
    case "thought":
    case "reads":
      return true;
    case "todos":
      return item.todos.every((todo) => todo.status === "completed");
    case "tool":
      return !callStays(item.call, cwd, runningCalls);
    case "agents":
      return !item.calls.some((call) => runningCalls.has(call.id));
    default:
      return false;
  }
}

const time = (value: string | undefined) => (value ? Date.parse(value) : Number.NaN);

function itemTimes(item: ConversationItem): number[] {
  if (item.kind === "user" || item.kind === "text") return [time(item.at)];
  return callsOf(item).flatMap((call) => [time(call.startedAt), time(call.endedAt)]);
}

export function turnDuration(
  items: readonly ConversationItem[],
  prompt: ConversationItem | undefined,
): number | null {
  const times = items.flatMap(itemTimes).filter((at) => !Number.isNaN(at));
  const asked = prompt?.kind === "user" ? time(prompt.at) : Number.NaN;
  if (times.length === 0) return null;
  const start = Number.isNaN(asked) ? Math.min(...times) : asked;
  const duration = Math.max(...times) - start;
  return duration > 0 ? duration : null;
}

export function foldSummary(
  folded: readonly ConversationItem[],
  turn: readonly ConversationItem[],
  prompt: ConversationItem | undefined,
): FoldSummary {
  const calls = folded.flatMap(callsOf);
  return {
    steps: calls.length + folded.filter((item) => item.kind === "todos").length,
    failed: calls.filter((call) => call.result?.isError).length,
    durationMs: turnDuration(turn, prompt),
  };
}

export const foldKey = (turnKey: string) => `fold:${turnKey}`;

function segments(items: readonly ConversationItem[], indices: readonly number[]): number[][] {
  const split: number[][] = [];
  for (const index of indices) {
    const current = split.at(-1);
    if (!current || items[index].kind === "command") split.push([index]);
    else current.push(index);
  }
  return split;
}

export function lastFoldKey(
  items: readonly ConversationItem[],
  indices: readonly number[],
): string {
  return foldKey(items[segments(items, indices).at(-1)?.[0] ?? indices[0]].id);
}

export function historyRows(
  items: readonly ConversationItem[],
  groups: readonly (readonly number[])[],
  { cwd, enabled, liveGroup, runningCalls }: FoldOptions,
): HistoryRow[] {
  const rows: HistoryRow[] = [];
  groups.forEach((indices, group) => {
    const itemRow = (index: number): HistoryRow => ({
      kind: "item",
      key: items[index].id,
      group,
      index,
    });
    if (!enabled || group === liveGroup || opensTurn(items[indices[0]])) {
      rows.push(...indices.map(itemRow));
      return;
    }
    const asked = groups[group - 1] ? items[groups[group - 1][0]] : undefined;
    for (const segment of segments(items, indices)) {
      const answer = segment.findLast((index) => items[index].kind === "text");
      const folded = segment.filter(
        (index) => index !== answer && folds(items[index], cwd, runningCalls),
      );
      const foldedSet = new Set(folded);
      const turn = segment.map((index) => items[index]);
      const prompt = items[segment[0]].kind === "command" ? undefined : asked;
      for (const index of segment) {
        if (index === folded[0]) {
          rows.push({
            kind: "fold",
            key: foldKey(items[segment[0]].id),
            group,
            indices: folded,
            summary: foldSummary(
              folded.map((at) => items[at]),
              turn,
              prompt,
            ),
          });
        } else if (!foldedSet.has(index)) rows.push(itemRow(index));
      }
    }
  });
  return rows;
}

export function rowInserts<T>(
  rows: readonly HistoryRow[],
  afterItems: ReadonlyMap<number, readonly T[]>,
): Map<number, T[]> {
  const after = new Map<number, T[]>();
  if (afterItems.size === 0) return after;
  rows.forEach((row, rowIndex) => {
    const indices = row.kind === "fold" ? row.indices : [row.index];
    const list = indices.flatMap((index) => afterItems.get(index) ?? []);
    if (list.length > 0) after.set(rowIndex, list);
  });
  return after;
}

const seconds = (ms: number) =>
  ms < 10_000 ? `${Math.max(1, Math.round(ms / 1000))}s` : formatDuration(ms);

export function foldLabel({ steps, failed, durationMs }: FoldSummary) {
  return {
    verb: durationMs === null ? "Worked" : `Worked for ${seconds(durationMs)}`,
    steps: steps > 0 ? `${steps} ${steps === 1 ? "step" : "steps"}` : "",
    failed: failed > 0 ? `${failed} failed` : "",
  };
}

function searchableText(item: ConversationItem, cwd: string): string[] {
  switch (item.kind) {
    case "text":
      return [item.text];
    case "thought":
      return [`Thought for ${item.seconds}s`];
    case "todos":
      return item.todos.map((todo) => todo.label);
    case "reads":
      return ["Read", `${item.calls.length} files`];
    case "agents":
      return [`${item.calls.length} agents`, "in parallel"];
    case "tool": {
      const display = describeTool(item.call, cwd);
      return [
        display.verb,
        display.target,
        display.aside ?? "",
        display.tag ?? "",
        display.meta ?? "",
        display.note?.text ?? "",
        display.detail?.kind === "note" ? display.detail.text : "",
      ];
    }
    default:
      return [];
  }
}

export function foldMatches(
  folded: readonly ConversationItem[],
  query: string,
  cwd: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return false;
  return folded.some((item) =>
    searchableText(item, cwd).some((text) => text.toLowerCase().includes(needle)),
  );
}
