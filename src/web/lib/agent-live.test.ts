import { describe, expect, it } from "vite-plus/test";
import {
  EMPTY_LIVE,
  LIVE_TOOL_FIELDS,
  applyLiveEvent,
  mergeEntries,
  partialField,
  turnTokens,
  type LiveState,
} from "@/lib/agent-live";
import { buildConversation } from "@/lib/transcript";

const stream = (event: object) => ({ type: "stream_event", event });
const startTool = (name: string) =>
  applyLiveEvent(
    EMPTY_LIVE,
    stream({ type: "content_block_start", index: 0, content_block: { type: "tool_use", name } }),
  );
const jsonDelta = (state: LiveState, partial: string) =>
  applyLiveEvent(
    state,
    stream({
      type: "content_block_delta",
      index: 0,
      delta: { type: "input_json_delta", partial_json: partial },
    }),
  );
const toolInput = (state: LiveState) => {
  const block = state.blocks[0];
  return block?.kind === "tool" ? block.input : null;
};

describe("applyLiveEvent", () => {
  it("builds the text Claude is writing from its deltas", () => {
    let state = EMPTY_LIVE;
    for (const event of [
      stream({ type: "message_start" }),
      stream({ type: "content_block_start", index: 1, content_block: { type: "text" } }),
      stream({
        type: "content_block_delta",
        index: 1,
        delta: { type: "text_delta", text: "Hola, q" },
      }),
      stream({
        type: "content_block_delta",
        index: 1,
        delta: { type: "text_delta", text: "ué tal" },
      }),
    ]) {
      state = applyLiveEvent(state, event);
    }
    expect(state.blocks).toEqual([{ kind: "text", index: 1, text: "Hola, qué tal" }]);
    state = applyLiveEvent(state, stream({ type: "content_block_stop", index: 1 }));
    expect(state.blocks).toEqual([]);
  });

  it("keeps finished messages with the transcript's field names", () => {
    const state = applyLiveEvent(EMPTY_LIVE, {
      type: "user",
      uuid: "u1",
      tool_use_result: { stdout: "ok" },
    });
    expect(state.entries[0]).toMatchObject({ uuid: "u1", toolUseResult: { stdout: "ok" } });
  });

  it("drops the live block as soon as the finished message arrives", () => {
    let state = applyLiveEvent(
      EMPTY_LIVE,
      stream({ type: "content_block_start", index: 0, content_block: { type: "text" } }),
    );
    state = applyLiveEvent(state, {
      type: "assistant",
      uuid: "a1",
      message: { content: [{ type: "text", text: "Hola" }] },
    });
    expect(state.blocks).toEqual([]);
    expect(state.entries).toHaveLength(1);
  });

  it("keeps the same blocks while thinking streams in", () => {
    let state = applyLiveEvent(
      EMPTY_LIVE,
      stream({ type: "content_block_start", index: 0, content_block: { type: "thinking" } }),
    );
    const blocks = state.blocks;
    state = applyLiveEvent(
      state,
      stream({
        type: "content_block_delta",
        index: 0,
        delta: { type: "thinking_delta", thinking: "Let me see" },
      }),
    );
    expect(state.blocks).toBe(blocks);
    expect(applyLiveEvent(state, stream({ type: "content_block_stop", index: 3 })).blocks).toBe(
      blocks,
    );
  });

  it("ignores what subagents stream", () => {
    const state = applyLiveEvent(EMPTY_LIVE, { type: "assistant", parent_tool_use_id: "t1" });
    expect(state).toBe(EMPTY_LIVE);
  });
});

describe("turnTokens", () => {
  it("estimates while streaming and adds up every message of the turn", () => {
    let state = EMPTY_LIVE;
    for (const event of [
      stream({ type: "message_start" }),
      { type: "system", subtype: "thinking_tokens", estimated_tokens: 200 },
      stream({
        type: "content_block_delta",
        index: 1,
        delta: { type: "text_delta", text: "x".repeat(40) },
      }),
    ]) {
      state = applyLiveEvent(state, event);
    }
    expect(turnTokens(state)).toBe(210);
    state = applyLiveEvent(state, stream({ type: "message_delta", usage: { output_tokens: 385 } }));
    state = applyLiveEvent(state, stream({ type: "message_stop" }));
    state = applyLiveEvent(state, stream({ type: "message_start" }));
    expect(turnTokens(state)).toBe(385);
    state = applyLiveEvent(state, { type: "result" });
    expect(turnTokens(state)).toBe(0);
  });
});

describe("mergeEntries", () => {
  it("adds live messages the transcript has not written yet", () => {
    const merged = mergeEntries([{ uuid: "a" }], [{ uuid: "a" }, { uuid: "b" }]);
    expect(merged).toEqual([{ uuid: "a" }, { uuid: "b" }]);
  });
});

describe("live tool input", () => {
  const sample =
    '{"command": "echo \\"hi\\" caf\\u00e9 \\\\ done", "description": "Run it", "timeout": 5,' +
    ' "file_path": "/a/b.ts", "pattern" : "x\\ny", "url": "https://a.dev", "query": ""}';

  it("reads every field as it arrives, wherever a chunk ends", () => {
    for (let split = 0; split <= sample.length; split++) {
      let state = startTool("Bash");
      for (const chunk of [sample.slice(0, split), sample.slice(split)]) {
        state = jsonDelta(state, chunk);
      }
      const prefix = sample.slice(0, split);
      const byPrefix = jsonDelta(startTool("Bash"), prefix);
      for (const field of LIVE_TOOL_FIELDS) {
        expect(toolInput(byPrefix)?.[field]).toBe(partialField(prefix, field));
        expect(toolInput(state)?.[field]).toBe(partialField(sample, field));
      }
    }
  });

  it("matches the whole JSON at every character", () => {
    let state = startTool("Bash");
    for (let end = 1; end <= sample.length; end++) {
      state = jsonDelta(state, sample[end - 1]);
      for (const field of LIVE_TOOL_FIELDS) {
        expect(toolInput(state)?.[field]).toBe(partialField(sample.slice(0, end), field));
      }
    }
    expect(toolInput(state)?.command).toBe('echo "hi" café \\ done');
  });

  it("only reads top-level fields", () => {
    const state = jsonDelta(
      startTool("Write"),
      '{"content": "{\\"command\\": \\"rm\\"}", "options": {"url": "x"}, "url": "y',
    );
    expect(toolInput(state)).toMatchObject({ command: "", url: "y" });
  });

  it("keeps the same input while unread fields stream in", () => {
    let state = jsonDelta(startTool("Write"), '{"file_path": "/a.ts", "content": "');
    const input = toolInput(state);
    state = jsonDelta(state, "const a = 1;");
    expect(toolInput(state)).toBe(input);
  });
});

describe("partialField", () => {
  it("reads a field from JSON that is still arriving", () => {
    expect(partialField('{"command": "yarn te', "command")).toBe("yarn te");
    expect(partialField('{"file_path": "/a/b.ts", "old', "file_path")).toBe("/a/b.ts");
  });
});

describe("moving to a branch", () => {
  it("shows the announcement that arrives live as a moved row", () => {
    const state = applyLiveEvent(EMPTY_LIVE, {
      type: "user",
      uuid: "live-1",
      message: {
        content:
          "[Nex: moved to feat/fix-tax from main]\nYou now work in /w. Then answer the message below.\n[/Nex]\n\nShip it",
      },
    });
    expect(buildConversation(mergeEntries([], state.entries))).toEqual([
      { kind: "moved", id: "live-1-moved", branch: "feat/fix-tax", base: "main" },
      { kind: "user", id: "live-1", text: "Ship it" },
    ]);
  });

  it("tells a failed move apart from a crash", () => {
    const state = applyLiveEvent(EMPTY_LIVE, {
      type: "nex_exit",
      code: null,
      log: "ENOENT",
      reason: "move-failed",
    });
    expect(state.exit).toMatchObject({ moveFailed: true, missingWorktree: false, log: "ENOENT" });
  });
});
