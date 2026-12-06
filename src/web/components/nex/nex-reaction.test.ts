import { describe, expect, it } from "vite-plus/test";
import { isViewing, quietPlacement } from "@/components/nex/nex-reaction";

describe("isViewing", () => {
  it("follows the focused task first", () => {
    const state = { homeView: "tasks" as const, activeTaskId: "a", focusedTaskId: "b" };
    expect(isViewing("b", state)).toBe(true);
    expect(isViewing("a", state)).toBe(false);
  });

  it("counts the active card only while Tasks is shown", () => {
    expect(isViewing("a", { homeView: "tasks", activeTaskId: "a", focusedTaskId: null })).toBe(
      true,
    );
    expect(isViewing("a", { homeView: "overview", activeTaskId: "a", focusedTaskId: null })).toBe(
      false,
    );
  });
});

describe("quietPlacement", () => {
  it("puts card views on the card and the rest in the side panel", () => {
    expect(quietPlacement("agent")).toEqual({ card: "agent", dock: null });
    expect(quietPlacement("changes")).toEqual({ card: "changes", dock: "changes" });
    expect(quietPlacement("files")).toEqual({ card: null, dock: "files" });
    expect(quietPlacement("browser")).toEqual({ card: null, dock: "browser" });
  });
});
