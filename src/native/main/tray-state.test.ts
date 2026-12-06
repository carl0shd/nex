import { describe, expect, it } from "vite-plus/test";
import { trayLabel, trayState, trayTooltip } from "@native/main/tray-state";

const session = (
  id: string,
  projectId: string,
  runResult: "quiet" | "attention" | null = null,
  runSeen = false,
) => ({
  id,
  title: `Task ${id}`,
  name: id,
  projectId,
  runResult,
  runSeen,
});

describe("trayState", () => {
  const input = {
    sessions: [
      session("s1", "p1"),
      session("s2", "p1", "attention"),
      session("s3", "p2"),
      session("s4", "p2", "attention"),
      session("s5", "p1", "quiet"),
      session("s6", "p1", "attention", true),
    ],
    projects: [
      { id: "p1", workspaceId: "w1" },
      { id: "p2", workspaceId: "hidden" },
    ],
    workspaces: [
      { id: "w1", archived: false },
      { id: "hidden", archived: true },
    ],
    asking: ["s1", "s3"],
    running: ["s5", "s3"],
  };

  it("lists what waits and counts what works, outside hidden workspaces", () => {
    expect(trayState(input)).toEqual({
      waiting: [
        { id: "s1", title: "Task s1" },
        { id: "s2", title: "Task s2" },
      ],
      working: 1,
    });
  });

  it("is quiet with nothing going on", () => {
    expect(trayState({ ...input, sessions: [], asking: [], running: [] })).toEqual({
      waiting: [],
      working: 0,
    });
  });
});

describe("trayLabel", () => {
  it("keeps one short line", () => {
    expect(trayLabel("Fix booking sync\nmore")).toBe("Fix booking sync");
    expect(trayLabel("x".repeat(60))).toHaveLength(48);
    expect(trayLabel("  ")).toBe("Untitled");
  });
});

describe("trayTooltip", () => {
  it("counts what waits", () => {
    expect(trayTooltip({ waiting: [], working: 2 })).toBe("Nex");
    expect(trayTooltip({ waiting: [{ id: "a", title: "A" }], working: 0 })).toBe(
      "Nex · 1 needs you",
    );
    expect(
      trayTooltip({
        waiting: [
          { id: "a", title: "A" },
          { id: "b", title: "B" },
        ],
        working: 0,
      }),
    ).toBe("Nex · 2 need you");
  });
});
