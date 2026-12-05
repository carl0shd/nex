import { describe, expect, it } from "vite-plus/test";
import type { SidebarWorkspace } from "@/components/sidebar/types";
import { dropIndex, groupByWorkspace, moveItem, placeSubset } from "@/lib/agent-strip";

const task = (id: string) => ({ id, title: id, status: "idle" as const, openedAt: 0 });

const workspace = (id: string, projects: string[][]): SidebarWorkspace => ({
  id,
  name: id,
  color: "",
  expanded: true,
  projects: projects.map((tasks, index) => ({ name: `${id}-${index}`, tasks: tasks.map(task) })),
});

describe("groupByWorkspace", () => {
  it("groups items by workspace and keeps their order", () => {
    const groups = groupByWorkspace(
      [{ id: "c" }, { id: "a" }, { id: "b" }, { id: "d" }],
      [workspace("acme", [["b"], ["a", "c"]]), workspace("toteat", [["d"]])],
    );
    expect(groups.map((group) => [group.workspace.id, group.items.map((item) => item.id)])).toEqual(
      [
        ["acme", ["c", "a", "b"]],
        ["toteat", ["d"]],
      ],
    );
  });

  it("leaves out workspaces without items and tasks that aren't items", () => {
    const groups = groupByWorkspace(
      [{ id: "a" }],
      [workspace("empty", [["x"]]), workspace("acme", [["a", "minimized"]])],
    );
    expect(groups.map((group) => [group.workspace.id, group.items.length])).toEqual([["acme", 1]]);
  });
});

describe("moveItem", () => {
  it("moves one item to a new index", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });
});

describe("placeSubset", () => {
  it("reorders a row's tasks in the places they held among all tasks", () => {
    expect(placeSubset(["a", "x", "b", "y", "c"], ["c", "a", "b"])).toEqual([
      "c",
      "x",
      "a",
      "y",
      "b",
    ]);
  });
});

describe("dropIndex", () => {
  const slots = [0, 610, 1220, 1830].map((left) => ({ left, width: 600 }));
  it("passes a card once the dragged one covers 70% of it", () => {
    expect(dropIndex(slots, 0, 420)).toBe(0);
    expect(dropIndex(slots, 0, 440)).toBe(1);
    expect(dropIndex(slots, 0, 1050)).toBe(2);
    expect(dropIndex(slots, 3, -440)).toBe(2);
    expect(dropIndex(slots, 3, -420)).toBe(3);
  });
});
