import type { ReactNode } from "react";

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

export function insertsAfterItems(
  inserts: readonly ConversationInsert[],
  items: readonly { kind: string; at?: string }[],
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
    add(
      lastOfTurn,
      list.filter((insert) => insert.place === "end"),
    );
  }
  return after;
}
