import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { describe, expect, it } from "vite-plus/test";
import { listTranscriptFiles, recordsFrom } from "@native/usage/transcript";

const line = (usage: Record<string, unknown>) =>
  JSON.stringify({
    type: "assistant",
    sessionId: "s1",
    requestId: "r1",
    timestamp: "2026-12-11T10:00:00Z",
    message: { id: "m1", model: "claude-opus-5-5", usage },
  });

describe("recordsFrom", () => {
  it("reads one record for a plain assistant message", () => {
    const records = recordsFrom(
      line({ input_tokens: 3, output_tokens: 7, cache_read_input_tokens: 90 }),
    );
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      key: "m1:r1",
      model: "claude-opus-5-5",
      agentSessionId: "s1",
    });
    expect(records[0]?.tokens).toMatchObject({ input: 3, output: 7, cacheRead: 90 });
  });

  it("adds each advisor call under its own model", () => {
    const records = recordsFrom(
      line({
        input_tokens: 4,
        output_tokens: 10,
        iterations: [
          { type: "message", input_tokens: 2, output_tokens: 5 },
          {
            type: "advisor_message",
            model: "claude-fable-5-2",
            input_tokens: 100,
            output_tokens: 20,
          },
          { type: "message", input_tokens: 2, output_tokens: 5 },
        ],
      }),
    );
    expect(records.map((record) => [record.key, record.model])).toEqual([
      ["m1:r1", "claude-opus-5-5"],
      ["m1:r1:advisor:1", "claude-fable-5-2"],
    ]);
    expect(records[1]?.tokens).toMatchObject({ input: 100, output: 20 });
  });

  it("skips other lines and synthetic messages", () => {
    expect(recordsFrom(JSON.stringify({ type: "user" }))).toEqual([]);
    expect(recordsFrom("not json")).toEqual([]);
    expect(
      recordsFrom(
        JSON.stringify({
          type: "assistant",
          requestId: "r",
          message: { id: "m", model: "<synthetic>", usage: {} },
        }),
      ),
    ).toEqual([]);
  });
});

describe("listTranscriptFiles", () => {
  it("lists sessions, their subagents and workflow agents, not journals", () => {
    const root = mkdtempSync(join(tmpdir(), "nex-usage-"));
    const project = join(root, "projects", "-app");
    const run = join(project, "s1", "subagents", "workflows", "wf_1");
    mkdirSync(run, { recursive: true });
    for (const file of [
      join(project, "s1.jsonl"),
      join(project, "s1", "subagents", "agent-a.jsonl"),
      join(project, "s1", "subagents", "agent-a.meta.json"),
      join(run, "agent-b.jsonl"),
      join(run, "journal.jsonl"),
    ]) {
      writeFileSync(file, "");
    }
    try {
      expect(
        listTranscriptFiles(root)
          .map((file) => file.slice(project.length + 1))
          .sort(),
      ).toEqual([
        "s1.jsonl",
        "s1/subagents/agent-a.jsonl",
        "s1/subagents/workflows/wf_1/agent-b.jsonl",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
