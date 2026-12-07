import { describe, expect, it } from "vite-plus/test";
import { nextSelection, touchSelection } from "./touch-diff-selection";

describe("touch diff selection", () => {
  it("selects one line on the first tap", () => {
    expect(nextSelection(null, { path: "a.ts", line: 4, side: "additions" })).toEqual({
      path: "a.ts",
      range: { start: 4, end: 4, side: "additions", endSide: "additions" },
    });
  });

  it("extends to the second tap in the same file", () => {
    const first = nextSelection(null, { path: "a.ts", line: 4, side: "additions" });
    expect(nextSelection(first, { path: "a.ts", line: 9, side: "deletions" })).toEqual({
      path: "a.ts",
      range: { start: 4, end: 9, side: "additions", endSide: "deletions" },
    });
  });

  it("starts again in another file or after a range", () => {
    const first = nextSelection(null, { path: "a.ts", line: 4 });
    expect(nextSelection(first, { path: "b.ts", line: 2 }).range).toMatchObject({
      start: 2,
      end: 2,
    });
    const range = nextSelection(first, { path: "a.ts", line: 8 });
    expect(nextSelection(range, { path: "a.ts", line: 12 }).range).toMatchObject({
      start: 12,
      end: 12,
    });
  });

  it("turns the viewer's single-line taps into a range and keeps drags and clears", () => {
    const first = touchSelection(null, { path: "a.ts", range: { start: 3, end: 3 } });
    expect(touchSelection(first, { path: "a.ts", range: { start: 7, end: 7 } })?.range).toEqual({
      start: 3,
      end: 7,
      side: undefined,
      endSide: undefined,
    });
    const dragged = { path: "a.ts", range: { start: 1, end: 5 } };
    expect(touchSelection(first, dragged)).toBe(dragged);
    expect(touchSelection(first, null)).toBeNull();
    const picked = { path: "a.ts", range: { start: 7, end: 7 }, text: "total" };
    expect(touchSelection(first, picked)).toBe(picked);
  });
});
