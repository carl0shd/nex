import { describe, expect, it } from "vite-plus/test";
import {
  chainDepth,
  finishedMessage,
  firstLine,
  joinMessages,
  sqliteTimeMs,
} from "@native/saved-agents/relay";
import { isAutomaticRun } from "@native/saved-agents/quiet-runs";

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

describe("isAutomaticRun", () => {
  it("is a run a schedule or an interval started", () => {
    expect(isAutomaticRun({ runTrigger: "schedule" })).toBe(true);
    expect(isAutomaticRun({ runTrigger: "interval" })).toBe(true);
    expect(isAutomaticRun({ runTrigger: "manual" })).toBe(false);
    expect(isAutomaticRun({ runTrigger: null })).toBe(false);
  });
});

describe("sqliteTimeMs", () => {
  it("reads SQLite's UTC times and ISO times alike", () => {
    expect(sqliteTimeMs("2026-12-05 10:00:00")).toBe(Date.UTC(2026, 11, 5, 10));
    expect(sqliteTimeMs("2026-12-05T10:00:00.000Z")).toBe(Date.UTC(2026, 11, 5, 10));
  });
});
