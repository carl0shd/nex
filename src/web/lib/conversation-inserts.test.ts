import { describe, expect, it } from "vite-plus/test";
import {
  insertsAfterItems,
  insertsByTurn,
  pendingMove,
  type ConversationInsert,
} from "@/lib/conversation-inserts";

const insert = (id: string, at: string, place: "start" | "end" = "start"): ConversationInsert => ({
  id,
  at,
  place,
  node: null,
});

const ids = (map: Map<number, ConversationInsert[]>) =>
  Object.fromEntries([...map].map(([key, list]) => [key, list.map((item) => item.id)]));

describe("insertsByTurn", () => {
  it("gives each insert to the last user message sent before it", () => {
    const turns = insertsByTurn(
      [insert("a", "2026-01-01T10:05:00Z"), insert("b", "2026-01-01T10:20:00Z")],
      ["2026-01-01T10:00:00Z", "2026-01-01T10:10:00Z"],
    );
    expect(ids(turns)).toEqual({ 0: ["a"], 1: ["b"] });
  });

  it("compares times as instants, not as text", () => {
    const turns = insertsByTurn(
      [insert("a", "2026-01-01T10:05:00+02:00")],
      ["2026-01-01T07:00:00Z", "2026-01-01T09:00:00Z"],
    );
    expect(ids(turns)).toEqual({ 0: ["a"] });
  });

  it("puts inserts older than every message in the first turn", () => {
    expect(
      ids(insertsByTurn([insert("a", "2026-01-01T09:00:00Z")], ["2026-01-01T10:00:00Z"])),
    ).toEqual({ 0: ["a"] });
    expect(ids(insertsByTurn([insert("a", "2026-01-01T09:00:00Z")], []))).toEqual({ 0: ["a"] });
  });

  it("never gives an insert to a message without a time", () => {
    const turns = insertsByTurn(
      [insert("a", "2026-01-01T10:30:00Z")],
      ["2026-01-01T10:00:00Z", undefined],
    );
    expect(ids(turns)).toEqual({ 0: ["a"] });
  });

  it("orders start inserts before end inserts, then by time", () => {
    const turns = insertsByTurn(
      [
        insert("late-end", "2026-01-01T10:09:00Z", "end"),
        insert("late-start", "2026-01-01T10:08:00Z"),
        insert("early-start", "2026-01-01T10:01:00Z"),
      ],
      ["2026-01-01T10:00:00Z"],
    );
    expect(ids(turns)).toEqual({ 0: ["early-start", "late-start", "late-end"] });
  });
});

describe("insertsAfterItems", () => {
  const items = [
    { kind: "user", at: "2026-01-01T10:00:00Z" },
    { kind: "text" },
    { kind: "tool" },
    { kind: "user", at: "2026-01-01T10:10:00Z" },
    { kind: "text" },
  ];

  it("places start inserts after the user bubble and end inserts after the turn", () => {
    const after = insertsAfterItems(
      [
        insert("recall-1", "2026-01-01T10:00:01Z"),
        insert("saved-1", "2026-01-01T10:05:00Z", "end"),
        insert("recall-2", "2026-01-01T10:10:01Z"),
        insert("saved-2", "2026-01-01T10:12:00Z", "end"),
      ],
      items,
    );
    expect(ids(after)).toEqual({
      0: ["recall-1"],
      2: ["saved-1"],
      3: ["recall-2"],
      4: ["saved-2"],
    });
  });

  it("puts both kinds after a message with no answer yet", () => {
    const after = insertsAfterItems(
      [insert("end", "2026-01-01T10:00:02Z", "end"), insert("start", "2026-01-01T10:00:01Z")],
      [{ kind: "user", at: "2026-01-01T10:00:00Z" }],
    );
    expect(ids(after)).toEqual({ 0: ["start", "end"] });
  });

  it("keeps an end insert after the step that started before it while the turn goes on", () => {
    const turn = [
      { kind: "user", at: "2026-01-01T10:00:00Z" },
      {
        kind: "tool",
        call: { startedAt: "2026-01-01T10:01:00Z", endedAt: "2026-01-01T10:01:05Z" },
      },
      {
        kind: "tool",
        call: { startedAt: "2026-01-01T10:02:00Z", endedAt: "2026-01-01T10:02:09Z" },
      },
      { kind: "text", at: "2026-01-01T10:03:00Z" },
      { kind: "reads", calls: [{ startedAt: "2026-01-01T10:04:00Z" }] },
    ];
    const saved = insert("saved", "2026-01-01T10:02:04Z", "end");
    expect(ids(insertsAfterItems([saved], turn))).toEqual({ 2: ["saved"] });
    expect(ids(insertsAfterItems([saved], turn.slice(0, 3)))).toEqual({ 2: ["saved"] });
    expect(ids(insertsAfterItems([insert("early", "2026-01-01T10:00:30Z", "end")], turn))).toEqual({
      0: ["early"],
    });
  });

  it("places nothing without items", () => {
    expect(insertsAfterItems([insert("a", "2026-01-01T10:00:00Z")], []).size).toBe(0);
  });
});

describe("pendingMove", () => {
  const moved = { branch: "feat/fix-tax", base: "main" };

  it("shows a move until the conversation has its announcement", () => {
    expect(pendingMove([{ kind: "user", id: "u1", text: "Fix the tax" }], moved)).toEqual(moved);
    expect(pendingMove([], moved)).toEqual(moved);
  });

  it("is gone once the transcript has the moved row for that branch", () => {
    expect(
      pendingMove([{ kind: "moved", id: "u2-moved", branch: "feat/fix-tax", base: "main" }], moved),
    ).toBeNull();
  });

  it("ignores an older move to another branch", () => {
    expect(
      pendingMove([{ kind: "moved", id: "u2-moved", branch: "feat/old", base: "main" }], moved),
    ).toEqual(moved);
    expect(pendingMove([], null)).toBeNull();
  });
});
