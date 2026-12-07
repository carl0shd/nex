import { describe, expect, it } from "vite-plus/test";
import { reuseItems, sameItem } from "@/lib/conversation-reuse";
import { buildConversation, type ConversationItem } from "@/lib/transcript";

const input = { file_path: "/w/a.ts", content: "x" };
const data = { type: "create" };

const entries = [
  { type: "user", uuid: "u1", message: { content: "Write a file" } },
  {
    type: "assistant",
    uuid: "a1",
    timestamp: "2026-01-01T00:00:01Z",
    message: { content: [{ type: "tool_use", id: "t1", name: "Write", input }] },
  },
];
const result = {
  type: "user",
  uuid: "r1",
  timestamp: "2026-01-01T00:00:02Z",
  toolUseResult: data,
  message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }] },
};

describe("reuseItems", () => {
  it("keeps the previous objects when a rebuild changes nothing", () => {
    const first = buildConversation(entries);
    const second = buildConversation(entries);
    expect(second[0]).not.toBe(first[0]);
    expect(reuseItems(first, second)).toBe(first);
  });

  it("reuses unchanged items and replaces the ones that changed", () => {
    const first = buildConversation(entries);
    const next = reuseItems(first, buildConversation([...entries, result]));
    expect(next[0]).toBe(first[0]);
    expect(next[1]).not.toBe(first[1]);
    expect(next[1].kind === "tool" && next[1].call.result?.text).toBe("ok");
  });

  it("keeps the old items and adds the new one when an entry is appended", () => {
    const first = buildConversation([...entries, result]);
    const reply = {
      type: "assistant",
      uuid: "a2",
      message: { content: [{ type: "text", text: "Done" }] },
    };
    const next = reuseItems(first, buildConversation([...entries, result, reply]));
    expect(next.slice(0, 2)).toEqual(first);
    expect(next[0]).toBe(first[0]);
    expect(next[1]).toBe(first[1]);
    expect(next).toHaveLength(3);
  });
});

describe("sameItem", () => {
  it("compares tool calls by their input reference and result", () => {
    const call = { id: "t", name: "Bash", input: { command: "ls" } };
    const a: ConversationItem = { kind: "tool", id: "x", call };
    expect(sameItem(a, { kind: "tool", id: "x", call: { ...call } })).toBe(true);
    expect(
      sameItem(a, { kind: "tool", id: "x", call: { ...call, input: { command: "ls" } } }),
    ).toBe(false);
    expect(
      sameItem(a, {
        kind: "tool",
        id: "x",
        call: { ...call, result: { text: "", isError: false, data: null } },
      }),
    ).toBe(false);
  });

  it("notices a todo that changed state", () => {
    const todos = [{ label: "Test", status: "pending" as const }];
    const a: ConversationItem = { kind: "todos", id: "t", todos };
    expect(sameItem(a, { kind: "todos", id: "t", todos: [{ ...todos[0] }] })).toBe(true);
    expect(
      sameItem(a, { kind: "todos", id: "t", todos: [{ label: "Test", status: "completed" }] }),
    ).toBe(false);
  });
});
