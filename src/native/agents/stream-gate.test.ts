import { describe, expect, it } from "vite-plus/test";
import { StreamGate, type StreamLine } from "@native/agents/stream-gate";

const stream = (event: object, extra: object = {}): StreamLine => ({
  type: "stream_event",
  event,
  parent_tool_use_id: null,
  ...extra,
});
const messageStart = stream({ type: "message_start", message: {} });
const textStart = (index: number) =>
  stream({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
const textDelta = (index: number, text: string) =>
  stream({ type: "content_block_delta", index, delta: { type: "text_delta", text } });
const blockStop = (index: number) => stream({ type: "content_block_stop", index });
const payload = (line: StreamLine) => line.event as Record<string, unknown>;
const deltaText = (line: StreamLine) =>
  (payload(line).delta as { text?: string } | undefined)?.text;

const NEVER_WITHHELD: StreamLine[] = [
  { type: "assistant", message: { content: [{ type: "text", text: "hi" }] } },
  { type: "user", message: { content: [{ type: "tool_result", content: "ok" }] } },
  { type: "result", result: "done" },
  { type: "system", subtype: "init" },
  { type: "system", subtype: "thinking_tokens", estimated_tokens: 3 },
  { type: "nex_exit", code: 1, log: "" },
  { type: "control_request", request: {} },
  { type: "something_new" },
];

describe("StreamGate", () => {
  it("never withholds a line that isn't a stream event, live or not", () => {
    for (const live of [true, false]) {
      const gate = new StreamGate(live);
      gate.push(messageStart);
      gate.push(textStart(0));
      for (const line of NEVER_WITHHELD) expect(gate.push(line)).toContain(line);
    }
  });

  it("always sends message start, delta and stop in the background", () => {
    const gate = new StreamGate(false);
    const delta = stream({ type: "message_delta", usage: { output_tokens: 4 } });
    const stop = stream({ type: "message_stop" });
    expect(gate.push(messageStart)).toEqual([messageStart]);
    expect(gate.push(textStart(0))).toEqual([]);
    expect(gate.push(textDelta(0, "a"))).toEqual([]);
    expect(gate.push(blockStop(0))).toEqual([]);
    expect(gate.push(delta)).toEqual([delta]);
    expect(gate.push(stop)).toEqual([stop]);
  });

  it("merges consecutive deltas of one block while live", () => {
    const gate = new StreamGate(true);
    gate.push(messageStart);
    expect(gate.push(textStart(0))).toEqual([textStart(0)]);
    expect(gate.push(textDelta(0, "Hel"))).toEqual([]);
    expect(gate.push(textDelta(0, "lo"))).toEqual([]);
    expect(gate.hasPending).toBe(true);
    const flushed = gate.flush();
    expect(flushed).toHaveLength(1);
    expect(deltaText(flushed[0])).toBe("Hello");
    expect(gate.hasPending).toBe(false);
  });

  it("keeps order: a pending delta goes out before the next other line", () => {
    const gate = new StreamGate(true);
    gate.push(messageStart);
    gate.push(textStart(0));
    gate.push(textDelta(0, "a"));
    const result = { type: "result" };
    const out = gate.push(result);
    expect(out).toHaveLength(2);
    expect(deltaText(out[0])).toBe("a");
    expect(out[1]).toBe(result);

    gate.push(messageStart);
    gate.push(textStart(1));
    gate.push(textDelta(1, "b"));
    const next = gate.push(textDelta(2, "c"));
    expect(next.map(deltaText)).toEqual(["b"]);
    expect(gate.push(blockStop(2)).map((line) => payload(line).type)).toEqual([
      "content_block_delta",
      "content_block_stop",
    ]);
  });

  it("drops subagent stream events", () => {
    const gate = new StreamGate(true);
    const subagent = { parent_tool_use_id: "toolu_1" };
    expect(gate.push(stream(payload(textStart(0)), subagent))).toEqual([]);
    expect(gate.push(stream(payload(textDelta(0, "x")), subagent))).toEqual([]);
    expect(gate.hasPending).toBe(false);
  });

  it("sends the pending delta when the session leaves the screen", () => {
    const gate = new StreamGate(true);
    gate.push(messageStart);
    gate.push(textStart(0));
    gate.push(textDelta(0, "a"));
    expect(gate.setLive(false).map(deltaText)).toEqual(["a"]);
    expect(gate.push(textDelta(0, "b"))).toEqual([]);
  });

  it("replays the open message when the session comes back", () => {
    const gate = new StreamGate(false);
    gate.push(messageStart);
    gate.push(textStart(0));
    gate.push(textDelta(0, "Hel"));
    gate.push(textDelta(0, "lo"));
    gate.push(blockStop(0));
    gate.push(textStart(1));
    gate.push(textDelta(1, "Wor"));
    const replay = gate.setLive(true);
    expect(replay.map((line) => payload(line).type)).toEqual([
      "message_start",
      "content_block_start",
      "content_block_delta",
      "content_block_stop",
      "content_block_start",
      "content_block_delta",
    ]);
    expect(replay.map(deltaText).filter(Boolean)).toEqual(["Hello", "Wor"]);
    expect(gate.setLive(true)).toEqual([]);
  });

  it("replays nothing once the message is over", () => {
    const gate = new StreamGate(false);
    gate.push(messageStart);
    gate.push(textStart(0));
    gate.push(textDelta(0, "a"));
    gate.push(stream({ type: "message_stop" }));
    expect(gate.setLive(true)).toEqual([]);
  });

  it("forgets everything on reset", () => {
    const gate = new StreamGate(false);
    gate.push(messageStart);
    gate.push(textStart(0));
    gate.push(textDelta(0, "a"));
    gate.reset();
    expect(gate.setLive(true)).toEqual([]);
  });
});
