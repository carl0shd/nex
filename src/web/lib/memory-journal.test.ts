import { describe, expect, it } from "vite-plus/test";
import type { MemoryEvent, MemoryHit } from "@native/memory/types";
import {
  countLabel,
  journalEvents,
  memoryDate,
  memoryRows,
  mergeMemoryEvents,
  savedLabel,
  usedLabel,
} from "@/lib/memory-journal";

const source = { layer: "project" as const, name: "me/shop", label: "app-meridian" };
const hit = (path: string, title = path): MemoryHit => ({
  brain: "me/shop",
  path,
  title,
  source,
  updatedAt: null,
});

const recalled = (id: string, turn: number, at: string, hits: MemoryHit[]): MemoryEvent => ({
  id,
  sessionId: "s1",
  turn,
  at,
  kind: "recalled",
  hits,
});

describe("memoryRows", () => {
  it("joins every read of a turn into one row without repeats", () => {
    const rows = memoryRows([
      recalled("c1:2", 1, "2026-12-01T10:00:01Z", [hit("a"), hit("b")]),
      recalled("c1:4", 1, "2026-12-01T10:00:03Z", [hit("b"), hit("c")]),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind === "used" && rows[0].hits.map((item) => item.path)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(rows[0].at).toBe("2026-12-01T10:00:01Z");
  });

  it("keeps turns and conversations apart", () => {
    const rows = memoryRows([
      recalled("c1:2", 1, "2026-12-01T10:00:01Z", [hit("a")]),
      recalled("c1:6", 2, "2026-12-01T10:05:00Z", [hit("a")]),
      recalled("c2:1", 1, "2026-12-01T11:00:00Z", [hit("a")]),
    ]);
    expect(rows).toHaveLength(3);
  });

  it("gives each save its own row", () => {
    const rows = memoryRows([
      {
        id: "c1:9",
        sessionId: "s1",
        turn: 2,
        at: "2026-12-01T10:06:00Z",
        kind: "saved",
        hit: hit("d", "Discounts cap at 20%"),
      },
    ]);
    expect(rows).toEqual([
      {
        kind: "saved",
        id: "c1:9",
        at: "2026-12-01T10:06:00Z",
        hit: hit("d", "Discounts cap at 20%"),
      },
    ]);
  });
});

describe("mergeMemoryEvents", () => {
  it("adds only new events, in order", () => {
    const first = recalled("c1:2", 1, "2026-12-01T10:00:01Z", [hit("a")]);
    const second = recalled("c1:4", 1, "2026-12-01T10:00:00Z", [hit("b")]);
    const merged = mergeMemoryEvents([first], [first, second]);
    expect(merged.map((event) => event.id)).toEqual(["c1:4", "c1:2"]);
  });
});

describe("labels", () => {
  it("counts memories", () => {
    expect(usedLabel(1)).toBe("Used 1 memory");
    expect(usedLabel(3)).toBe("Used 3 memories");
    expect(countLabel(1280)).toBe("1,280 memories");
  });

  it("names where a memory was saved", () => {
    expect(savedLabel(hit("x"))).toBe("Saved to app-meridian memory");
  });

  it("shows a short date", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    expect(memoryDate("2026-11-28", now)).toBe("Nov 28");
    expect(memoryDate("2025-11-28", now)).toBe("Nov 28, 2025");
    expect(memoryDate(null, now)).toBe("");
  });
});

describe("journalEvents", () => {
  it("is shared with the main process", () => {
    const line =
      '{"at":"2026-12-06T01:29:57.329Z","turn":2,"what":"saved","arrow":"write","brain":"me/shop","path":"k/a.md","title":"A","label":"project","call":"t"}';
    const events = journalEvents(line, {
      sessionId: "s1",
      claudeSessionId: "c1",
      sourceOf: () => source,
    });
    expect(events[0].kind).toBe("saved");
  });
});
