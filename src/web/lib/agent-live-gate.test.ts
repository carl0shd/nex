import { describe, expect, it } from "vite-plus/test";
import { StreamGate, type StreamLine } from "@native/agents/stream-gate";
import { EMPTY_LIVE, applyLiveEvent, type LiveState } from "@/lib/agent-live";

const stream = (event: object, parent: string | null = null): StreamLine => ({
  type: "stream_event",
  event,
  parent_tool_use_id: parent,
  session_id: "claude",
});
const start = (index: number, type: string, name?: string) =>
  stream({ type: "content_block_start", index, content_block: { type, name } });
const delta = (index: number, type: string, field: string, value: string) =>
  stream({ type: "content_block_delta", index, delta: { type, [field]: value } });
const text = (index: number, value: string) => delta(index, "text_delta", "text", value);
const json = (index: number, value: string) =>
  delta(index, "input_json_delta", "partial_json", value);
const thinking = (index: number, value: string) =>
  delta(index, "thinking_delta", "thinking", value);
const stop = (index: number) => stream({ type: "content_block_stop", index });
const assistant = (...types: string[]): StreamLine => ({
  type: "assistant",
  parent_tool_use_id: null,
  message: { content: types.map((type) => ({ type })) },
});

const TURN: StreamLine[] = [
  { type: "system", subtype: "status", status: "requesting" },
  stream({ type: "message_start", message: {} }),
  start(0, "thinking"),
  thinking(0, "Let me "),
  thinking(0, "look"),
  delta(0, "signature_delta", "signature", "sig"),
  stop(0),
  assistant("thinking"),
  { type: "system", subtype: "thinking_tokens", estimated_tokens: 12 },
  start(1, "text"),
  text(1, "Hello"),
  text(1, " wor"),
  stream({ type: "content_block_start", index: 0, content_block: { type: "text" } }, "toolu_sub"),
  stream(
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "sub" } },
    "toolu_sub",
  ),
  text(1, "ld"),
  start(2, "tool_use", "Bash"),
  json(2, '{"comm'),
  json(2, 'and": "echo \\'),
  json(2, '"hi\\"'),
  json(2, '", "description": "Say h'),
  assistant("text"),
  text(1, "!"),
  json(2, 'i"}'),
  stop(1),
  stop(2),
  stream({ type: "message_delta", usage: { output_tokens: 40 } }),
  stream({ type: "message_stop" }),
  stream({ type: "message_start", message: {} }),
  start(0, "text"),
  text(0, "Second "),
  text(0, "message"),
  start(1, "tool_use", "Read"),
  json(1, '{"file_path": "/tmp/a'),
  json(1, '.ts"'),
];

const ENDED: StreamLine[] = [...TURN, stop(0), { type: "result", result: "done" }];

const fold = (events: readonly StreamLine[], from: LiveState = EMPTY_LIVE) =>
  events.reduce((state, event) => applyLiveEvent(state, event), from);

function run(gate: StreamGate, events: readonly StreamLine[]): StreamLine[] {
  return events.flatMap((event) => gate.push(event));
}

describe("the stream gate seen by the renderer", () => {
  it("folds to the same state while live, at every point", () => {
    for (let at = 0; at <= TURN.length; at++) {
      const gate = new StreamGate(true);
      const sent = [...run(gate, TURN.slice(0, at)), ...gate.flush()];
      expect(fold(sent)).toEqual(fold(TURN.slice(0, at)));
    }
  });

  it("catches up exactly when a background session comes on screen", () => {
    for (let at = 0; at <= TURN.length; at++) {
      const gate = new StreamGate(false);
      const sent = [...run(gate, TURN.slice(0, at)), ...gate.setLive(true)];
      expect(fold(sent)).toEqual(fold(TURN.slice(0, at)));
    }
  });

  it("catches up after leaving and coming back at any two points", () => {
    for (let leave = 0; leave <= ENDED.length; leave++) {
      for (let back = leave; back <= ENDED.length; back++) {
        const gate = new StreamGate(true);
        const sent = [
          ...run(gate, ENDED.slice(0, leave)),
          ...gate.setLive(false),
          ...run(gate, ENDED.slice(leave, back)),
          ...gate.setLive(true),
          ...run(gate, ENDED.slice(back)),
          ...gate.flush(),
        ];
        expect(fold(sent)).toEqual(fold(ENDED));
      }
    }
  });

  it("catches up mid-message after leaving and coming back", () => {
    for (let leave = 0; leave <= TURN.length; leave++) {
      for (let back = leave; back <= TURN.length; back++) {
        const gate = new StreamGate(true);
        const sent = [
          ...run(gate, TURN.slice(0, leave)),
          ...gate.setLive(false),
          ...run(gate, TURN.slice(leave, back)),
          ...gate.setLive(true),
        ];
        expect(fold(sent)).toEqual(fold(TURN.slice(0, back)));
      }
    }
  });
});
