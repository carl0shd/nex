import { describe, expect, it } from "vite-plus/test";
import type { ConversationItem, ToolCall } from "@/lib/transcript";
import {
  foldLabel,
  foldMatches,
  historyRows,
  lastFoldKey,
  responses,
  rowInserts,
  turnDuration,
  type FoldOptions,
  type HistoryRow,
} from "@/lib/turn-fold";

const CWD = "/repo";
const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 10, 0, seconds)).toISOString();

const user = (id: string, seconds = 0): ConversationItem => ({
  kind: "user",
  id,
  text: `ask ${id}`,
  at: at(seconds),
});
const text = (id: string, seconds?: number): ConversationItem => ({
  kind: "text",
  id,
  text: `text ${id}`,
  ...(seconds !== undefined && { at: at(seconds) }),
});

function call(id: string, name: string, fields: Partial<ToolCall> = {}): ToolCall {
  return {
    id,
    name,
    input: { command: `run ${id}`, file_path: `${CWD}/${id}.ts` },
    result: { text: "ok", isError: false, data: null },
    ...fields,
  };
}
const tool = (id: string, name = "Bash", fields: Partial<ToolCall> = {}): ConversationItem => ({
  kind: "tool",
  id,
  call: call(`call-${id}`, name, fields),
});
const failedTool = (id: string, message = "boom") =>
  tool(id, "Bash", { result: { text: message, isError: true, data: null } });

const OPTIONS: FoldOptions = {
  cwd: CWD,
  enabled: true,
  liveGroup: -1,
  runningCalls: new Set(),
};

function rowsOf(items: ConversationItem[], options: Partial<FoldOptions> = {}) {
  return historyRows(items, responses(items), { ...OPTIONS, ...options });
}

const shape = (rows: HistoryRow[], items: ConversationItem[]) =>
  rows.map((row) =>
    row.kind === "fold"
      ? `fold(${row.indices.map((index) => items[index].id).join(",")})`
      : row.key,
  );

describe("responses", () => {
  it("splits the conversation into prompts and the responses after them", () => {
    const items = [user("u1"), text("a"), tool("b"), user("u2"), text("c")];
    expect(responses(items)).toEqual([[0], [1, 2], [3], [4]]);
  });
});

describe("historyRows", () => {
  it("folds the steps of a finished turn and keeps its last text", () => {
    const items = [
      user("u1"),
      tool("t1"),
      text("mid"),
      { kind: "thought", id: "th", text: "", seconds: 4 } as ConversationItem,
      {
        kind: "reads",
        id: "r",
        calls: [call("r1", "Read"), call("r2", "Read")],
      } as ConversationItem,
      text("answer"),
    ];
    expect(shape(rowsOf(items), items)).toEqual(["u1", "fold(t1,mid,th,r)", "answer"]);
  });

  it("places the summary where the first folded item was and keeps visible rows in order", () => {
    const items = [
      user("u1"),
      tool("nex1", "mcp__nex__show"),
      tool("t1"),
      tool("nex2", "mcp__nex__notes_write"),
      tool("t2"),
      text("answer"),
    ];
    expect(shape(rowsOf(items), items)).toEqual(["u1", "nex1", "fold(t1,t2)", "nex2", "answer"]);
  });

  it("keeps pull requests, questions, plans, limits and system rows visible", () => {
    const pr = tool("pr", "Bash", {
      input: { command: "gh pr create --title x" },
      result: {
        text: "ok",
        isError: false,
        data: { stdout: "https://github.com/acme/shop/pull/42\n" },
      },
    });
    const items: ConversationItem[] = [
      user("u1"),
      tool("t1"),
      pr,
      tool("q", "AskUserQuestion"),
      tool("plan", "ExitPlanMode", { result: undefined }),
      { kind: "compacted", id: "c" },
      { kind: "divider", id: "d", label: "Interrupted by you" },
      { kind: "limit", id: "l", text: "limit" },
      { kind: "signedOut", id: "s" },
      { kind: "command", id: "cmd", name: "/mcp" },
    ];
    expect(shape(rowsOf(items), items)).toEqual([
      "u1",
      "fold(t1)",
      "pr",
      "q",
      "plan",
      "c",
      "d",
      "l",
      "s",
      "cmd",
    ]);
  });

  it("keeps agents and workflows that still run in the background visible", () => {
    const agent = tool("agent", "Agent");
    const items = [user("u1"), tool("t1"), agent, text("answer")];
    const rows = rowsOf(items, { runningCalls: new Set(["call-agent"]) });
    expect(shape(rows, items)).toEqual(["u1", "fold(t1)", "agent", "answer"]);
    expect(shape(rowsOf(items), items)).toEqual(["u1", "fold(t1,agent)", "answer"]);
  });

  it("keeps a plan with unfinished todos visible and folds a finished one", () => {
    const todos = (status: "completed" | "pending"): ConversationItem => ({
      kind: "todos",
      id: "todo",
      todos: [
        { label: "a", status: "completed" },
        { label: "b", status },
      ],
    });
    const open = [user("u1"), todos("pending"), tool("t1"), text("answer")];
    expect(shape(rowsOf(open), open)).toEqual(["u1", "todo", "fold(t1)", "answer"]);
    const done = [user("u1"), todos("completed"), tool("t1"), text("answer")];
    expect(shape(rowsOf(done), done)).toEqual(["u1", "fold(todo,t1)", "answer"]);
  });

  it("folds the work after a slash command on its own, keeping both answers", () => {
    const items: ConversationItem[] = [
      user("u1"),
      tool("t1"),
      text("a1"),
      { kind: "command", id: "cmd", name: "/review" },
      tool("t2"),
      text("mid"),
      text("a2"),
    ];
    const rows = rowsOf(items);
    expect(shape(rows, items)).toEqual(["u1", "fold(t1)", "a1", "cmd", "fold(t2,mid)", "a2"]);
    expect(rows.filter((row) => row.kind === "fold").map((row) => row.key)).toEqual([
      "fold:t1",
      "fold:cmd",
    ]);
    expect(lastFoldKey(items, responses(items)[1])).toBe("fold:cmd");
  });

  it("leaves the live turn unfolded", () => {
    const items = [user("u1"), tool("t1"), text("a1"), user("u2"), tool("t2"), text("a2")];
    expect(shape(rowsOf(items, { liveGroup: 3 }), items)).toEqual([
      "u1",
      "fold(t1)",
      "a1",
      "u2",
      "t2",
      "a2",
    ]);
  });

  it("shows no summary for a turn with nothing to fold", () => {
    const items = [user("u1"), text("answer"), user("u2"), tool("nex", "mcp__nex__show")];
    expect(rowsOf(items).every((row) => row.kind === "item")).toBe(true);
  });

  it("folds nothing when turned off", () => {
    const items = [user("u1"), tool("t1"), text("answer")];
    expect(shape(rowsOf(items, { enabled: false }), items)).toEqual(["u1", "t1", "answer"]);
  });

  it("keys the summary by its turn so it stays put as the turn changes", () => {
    const before = [user("u1"), tool("agent", "Agent"), tool("t1"), text("answer")];
    const running = rowsOf(before, { runningCalls: new Set(["call-agent"]) });
    const done = rowsOf(before);
    const foldOf = (rows: HistoryRow[]) => rows.find((row) => row.kind === "fold")?.key;
    expect(foldOf(running)).toBe("fold:agent");
    expect(foldOf(done)).toBe("fold:agent");
    expect(new Set(done.map((row) => row.key)).size).toBe(done.length);
  });

  it("counts steps, grouped reads by their calls, todos once and failures", () => {
    const items: ConversationItem[] = [
      user("u1"),
      tool("t1"),
      {
        kind: "reads",
        id: "r",
        calls: [call("r1", "Read"), call("r2", "Read"), call("r3", "Read")],
      },
      failedTool("t2"),
      tool("t3", "Edit", {
        result: {
          text: "The user doesn't want to proceed with this tool use.",
          isError: true,
          data: null,
        },
      }),
      {
        kind: "todos",
        id: "todo",
        todos: [{ label: "a", status: "completed" }],
      },
      text("mid"),
      text("answer"),
    ];
    const fold = rowsOf(items).find((row) => row.kind === "fold");
    expect(fold?.kind === "fold" && fold.summary.steps).toBe(7);
    expect(fold?.kind === "fold" && fold.summary.failed).toBe(2);
  });

  it("measures the turn from the prompt to its last step or answer", () => {
    const items = [
      user("u1", 0),
      tool("t1", "Bash", { startedAt: at(5), endedAt: at(12) }),
      text("answer", 40),
    ];
    const fold = rowsOf(items).find((row) => row.kind === "fold");
    expect(fold?.kind === "fold" && fold.summary.durationMs).toBe(40_000);
  });
});

describe("turnDuration", () => {
  it("starts at the first step when there is no prompt", () => {
    const items = [tool("t1", "Bash", { startedAt: at(10), endedAt: at(14) }), text("a", 25)];
    expect(turnDuration(items, undefined)).toBe(15_000);
  });

  it("is unknown without timestamps", () => {
    expect(turnDuration([tool("t1"), text("a")], undefined)).toBeNull();
    expect(turnDuration([text("a", 5)], text("not a prompt", 0))).toBeNull();
  });
});

describe("foldLabel", () => {
  it("says how long Claude worked, how many steps and how many failed", () => {
    expect(foldLabel({ steps: 5, failed: 1, durationMs: 40_000 })).toEqual({
      verb: "Worked for 40s",
      steps: "5 steps",
      failed: "1 failed",
    });
    expect(foldLabel({ steps: 1, failed: 0, durationMs: 4_200 })).toEqual({
      verb: "Worked for 4s",
      steps: "1 step",
      failed: "",
    });
    expect(foldLabel({ steps: 0, failed: 0, durationMs: 125_000 }).verb).toBe("Worked for 2m 5s");
    expect(foldLabel({ steps: 0, failed: 0, durationMs: null })).toEqual({
      verb: "Worked",
      steps: "",
      failed: "",
    });
  });
});

describe("rowInserts", () => {
  it("moves inserts anchored on folded items after the summary row", () => {
    const items = [user("u1"), tool("t1"), tool("t2"), text("answer")];
    const rows = rowsOf(items);
    const after = new Map([
      [0, ["used"]],
      [2, ["saved"]],
      [3, ["end"]],
    ]);
    expect(Object.fromEntries(rowInserts(rows, after))).toEqual({
      0: ["used"],
      1: ["saved"],
      2: ["end"],
    });
  });

  it("joins the inserts of several folded items in order", () => {
    const items = [user("u1"), tool("t1"), tool("t2"), text("answer")];
    const after = new Map([
      [1, ["a"]],
      [2, ["b"]],
    ]);
    expect(Object.fromEntries(rowInserts(rowsOf(items), after))).toEqual({ 1: ["a", "b"] });
  });
});

describe("foldMatches", () => {
  const folded = [
    tool("t1", "Bash", { input: { command: "pnpm test", description: "Run the tests" } }),
    text("mid"),
  ];

  it("finds text the folded rows show", () => {
    expect(foldMatches(folded, "the TESTS", CWD)).toBe(true);
    expect(foldMatches(folded, "text mid", CWD)).toBe(true);
  });

  it("finds nothing for an empty or absent query", () => {
    expect(foldMatches(folded, "  ", CWD)).toBe(false);
    expect(foldMatches(folded, "webhook", CWD)).toBe(false);
  });
});
