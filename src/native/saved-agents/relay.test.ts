import { describe, expect, it } from "vite-plus/test";
import { chainDepth, finishedMessage, firstLine, joinMessages } from "@native/saved-agents/relay";
import { staleQuietRuns, storedTime } from "@native/saved-agents/quiet-runs";

describe("finishedMessage", () => {
  it("names the agent and carries its answer", () => {
    expect(finishedMessage("Facturación", { answer: " 14 invoices. ", isError: false })).toBe(
      "Facturación finished: 14 invoices.",
    );
  });

  it("says when there was no answer or an error", () => {
    expect(finishedMessage("Soporte", { answer: "", isError: false })).toBe(
      "Soporte finished without an answer.",
    );
    expect(finishedMessage("Soporte", { answer: "Out of credit", isError: true })).toBe(
      "Soporte stopped with an error: Out of credit",
    );
  });

  it("clamps a long answer", () => {
    const message = finishedMessage("A", { answer: "x".repeat(10_000), isError: false });
    expect(message.length).toBeLessThan(6100);
    expect(message.endsWith("…")).toBe(true);
  });
});

describe("joinMessages", () => {
  it("separates several messages", () => {
    expect(joinMessages(["one", "two"])).toBe("one\n\n---\n\ntwo");
  });
});

describe("chainDepth", () => {
  const parents: Record<string, string | null> = { c: "b", b: "a", a: null, x: "y", y: "x" };
  const parentOf = (id: string) => parents[id] ?? null;

  it("counts the conversations up to the first one", () => {
    expect(chainDepth("a", parentOf)).toBe(1);
    expect(chainDepth("c", parentOf)).toBe(3);
  });

  it("stops on a loop", () => {
    expect(chainDepth("x", parentOf)).toBe(2);
  });
});

describe("firstLine", () => {
  it("takes the first line, clamped", () => {
    expect(firstLine("  Check the inbox\nthen reply")).toBe("Check the inbox");
    expect(firstLine("abcdef", 4)).toBe("abc…");
  });
});

describe("staleQuietRuns", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  const run = (id: string, createdAt: string, overrides = {}) => ({
    id,
    kind: "chat" as const,
    runTrigger: "interval" as const,
    runResult: "quiet" as const,
    createdAt,
    ...overrides,
  });

  it("reads the database's UTC timestamps", () => {
    expect(storedTime("2026-12-05 11:00:00")).toBe(Date.parse("2026-12-05T11:00:00Z"));
  });

  it("lists quiet automatic runs older than a day", () => {
    expect(
      staleQuietRuns(
        [
          run("old", "2026-12-04 11:00:00"),
          run("fresh", "2026-12-05 08:00:00"),
          run("loud", "2026-12-01 08:00:00", { runResult: "attention" }),
          run("manual", "2026-12-01 08:00:00", { runTrigger: "manual" }),
        ],
        now,
      ),
    ).toEqual(["old"]);
  });
});
