import { describe, expect, it } from "vite-plus/test";
import type { SidebarWorkspace } from "@/components/sidebar/types";
import { groupByWorkspace } from "@/lib/agent-strip";

const task = (id: string) => ({ id, title: id, status: "idle" as const, meta: "" });

const workspace = (id: string, projects: string[][]): SidebarWorkspace => ({
  id,
  name: id,
  color: "",
  expanded: true,
  projects: projects.map((tasks, index) => ({ name: `${id}-${index}`, tasks: tasks.map(task) })),
});

describe("groupByWorkspace", () => {
  it("groups items in sidebar order, project by project", () => {
    const groups = groupByWorkspace(
      [{ id: "c" }, { id: "a" }, { id: "b" }, { id: "d" }],
      [workspace("acme", [["b"], ["a", "c"]]), workspace("toteat", [["d"]])],
    );
    expect(groups.map((group) => [group.workspace.id, group.items.map((item) => item.id)])).toEqual(
      [
        ["acme", ["b", "a", "c"]],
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
