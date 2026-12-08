import { describe, expect, it } from "vite-plus/test";
import {
  alwaysShownFrom,
  estimateItemHeight,
  estimateRowHeight,
  shownIndexes,
  windowSlots,
} from "@/lib/conversation-window";

describe("estimateItemHeight", () => {
  it("grows a text item with its wrapped lines", () => {
    const short = estimateItemHeight({ kind: "text", id: "a", text: "Done." });
    const long = estimateItemHeight({ kind: "text", id: "b", text: "x".repeat(400) });
    expect(long).toBeGreaterThan(short * 4);
  });

  it("counts a user message's images", () => {
    const plain = estimateItemHeight({ kind: "user", id: "a", text: "Look" });
    const withImage = estimateItemHeight({ kind: "user", id: "b", text: "Look", images: ["x"] });
    expect(withImage).toBeGreaterThan(plain);
  });

  it("caps a command's open output", () => {
    const output = Array.from({ length: 200 }, (_, i) => `line ${i}`).join("\n");
    expect(estimateItemHeight({ kind: "command", id: "a", name: "/x", output })).toBeLessThan(400);
  });
});

describe("estimateRowHeight", () => {
  it("adds the gap, inserts and footer", () => {
    const item = { kind: "divider", id: "a", label: "Interrupted by you" } as const;
    const bare = estimateRowHeight(item, { gap: 0, inserts: 0, summary: false, changes: false });
    const full = estimateRowHeight(item, { gap: 12, inserts: 2, summary: true, changes: true });
    expect(full).toBeGreaterThan(bare + 12);
  });

  it("gives a folded turn the height of one step row", () => {
    const none = { gap: 0, inserts: 0, summary: false, changes: false };
    const step = { kind: "tool", id: "a", call: { id: "c", name: "Bash", input: {} } } as const;
    expect(estimateRowHeight("fold", none)).toBe(estimateRowHeight(step, none));
  });
});

describe("alwaysShownFrom", () => {
  it("keeps at least the minimum rows", () => {
    expect(alwaysShownFrom([100, 100, 100, 100, 100], 2, 0)).toBe(3);
  });

  it("keeps enough rows to cover the height", () => {
    expect(alwaysShownFrom([100, 100, 100, 100, 100], 1, 250)).toBe(2);
  });

  it("stops at the first row", () => {
    expect(alwaysShownFrom([10, 10], 5, 1000)).toBe(0);
    expect(alwaysShownFrom([], 5, 1000)).toBe(0);
  });
});

describe("shownIndexes", () => {
  it("joins the range with the rows always shown", () => {
    expect(shownIndexes([2, 3, 4], 8, 10)).toEqual([2, 3, 4, 8, 9]);
  });

  it("drops range rows the tail already covers", () => {
    expect(shownIndexes([6, 7, 8, 9], 8, 10)).toEqual([6, 7, 8, 9]);
  });

  it("keeps a selected span mounted, in order", () => {
    expect(shownIndexes([5, 6], 8, 10, { first: 2, last: 5 })).toEqual([2, 3, 4, 5, 6, 8, 9]);
  });

  it("clamps a span that runs past the list", () => {
    expect(shownIndexes([], 8, 10, { first: 0, last: Number.MAX_SAFE_INTEGER })).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
  });
});

describe("windowSlots", () => {
  const bounds = (index: number) => ({ start: 16 + index * 10, end: 26 + index * 10 });

  it("fills the space above, between and below the shown rows", () => {
    expect(windowSlots([2, 3, 8, 9], bounds, 16, 16 + 120)).toEqual([
      { kind: "gap", key: "gap-2", size: 20 },
      { kind: "row", index: 2 },
      { kind: "row", index: 3 },
      { kind: "gap", key: "gap-8", size: 40 },
      { kind: "row", index: 8 },
      { kind: "row", index: 9 },
      { kind: "gap", key: "gap-end", size: 20 },
    ]);
  });

  it("adds no gaps when every row shows", () => {
    expect(windowSlots([0, 1, 2], bounds, 16, 46)).toEqual([
      { kind: "row", index: 0 },
      { kind: "row", index: 1 },
      { kind: "row", index: 2 },
    ]);
  });
});
