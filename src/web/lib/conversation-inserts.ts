import type { ReactNode } from "react";
import type { ConversationItem } from "@/lib/transcript";

export interface ConversationInsert {
  id: string;
  at: string;
  place: "start" | "end";
  node: ReactNode;
}

const time = (value: string | undefined) => (value ? Date.parse(value) : Number.NaN);

const byPlaceThenTime = (a: ConversationInsert, b: ConversationInsert) =>
  a.place === b.place ? time(a.at) - time(b.at) : a.place === "start" ? -1 : 1;

export function insertsByTurn(
  inserts: readonly ConversationInsert[],
  userTimes: readonly (string | undefined)[],
): Map<number, ConversationInsert[]> {
  const times = userTimes.map(time);
  const turns = new Map<number, ConversationInsert[]>();
  for (const insert of inserts) {
    const at = time(insert.at);
    const turn = Math.max(
      times.findLastIndex((userAt) => !Number.isNaN(userAt) && userAt <= at),
      0,
    );
    turns.set(turn, [...(turns.get(turn) ?? []), insert]);
  }
  for (const list of turns.values()) list.sort(byPlaceThenTime);
  return turns;
}

interface TimedCall {
  startedAt?: string;
  endedAt?: string;
}

interface PlacedItem {
  kind: string;
  at?: string;
  call?: TimedCall;
  calls?: readonly TimedCall[];
}

const callTime = (call: TimedCall) => time(call.startedAt ?? call.endedAt);

function itemTime(item: PlacedItem): number {
  if (item.at) return time(item.at);
  if (item.call) return callTime(item.call);
  const last = item.calls?.at(-1);
  return last ? callTime(last) : Number.NaN;
}

// An "end" insert sits after the last step that started before it, so a memory saved
// mid-turn stays where it happened instead of following the turn's newest step.
function endIndex(items: readonly PlacedItem[], from: number, to: number, at: number): number {
  if (Number.isNaN(at)) return to;
  let timed = false;
  for (let index = to; index > from; index--) {
    const started = itemTime(items[index]);
    if (Number.isNaN(started)) continue;
    if (started <= at) return index;
    timed = true;
  }
  return timed ? from : to;
}

export function insertsAfterItems(
  inserts: readonly ConversationInsert[],
  items: readonly PlacedItem[],
): Map<number, ConversationInsert[]> {
  const after = new Map<number, ConversationInsert[]>();
  if (inserts.length === 0 || items.length === 0) return after;
  const users = items.flatMap((item, index) => (item.kind === "user" ? [index] : []));
  const turns = insertsByTurn(
    inserts,
    users.map((index) => items[index].at),
  );
  const add = (index: number, list: readonly ConversationInsert[]) => {
    if (list.length > 0) after.set(index, [...(after.get(index) ?? []), ...list]);
  };
  for (const [turn, list] of turns) {
    const lastOfTurn = (users[turn + 1] ?? items.length) - 1;
    const start = users[turn] ?? lastOfTurn;
    add(
      start,
      list.filter((insert) => insert.place === "start"),
    );
    for (const insert of list) {
      if (insert.place === "end")
        add(endIndex(items, start, lastOfTurn, time(insert.at)), [insert]);
    }
  }
  return after;
}

export interface BranchMove {
  branch: string;
  base: string;
}

export function pendingMove(
  items: readonly ConversationItem[],
  moved: BranchMove | null | undefined,
): BranchMove | null {
  if (!moved) return null;
  const announced = items.some((item) => item.kind === "moved" && item.branch === moved.branch);
  return announced ? null : moved;
}
