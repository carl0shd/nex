import { describe, expect, it } from "vite-plus/test";
import { movedOrder, workspaceOrder } from "@/lib/agent-order";

const agents = [
  { id: "b", workspaceId: "w1", sortOrder: 1 },
  { id: "x", workspaceId: "w2", sortOrder: 0 },
  { id: "a", workspaceId: "w1", sortOrder: 0 },
  { id: "c", workspaceId: "w1", sortOrder: 2 },
];

describe("workspaceOrder", () => {
  it("lists one workspace's agents in their order", () => {
    expect(workspaceOrder(agents, "w1")).toEqual(["a", "b", "c"]);
  });
});

describe("movedOrder", () => {
  it("swaps an agent with its neighbor in the same workspace", () => {
    expect(movedOrder(agents, "b", -1)).toEqual({ workspaceId: "w1", ids: ["b", "a", "c"] });
    expect(movedOrder(agents, "b", 1)).toEqual({ workspaceId: "w1", ids: ["a", "c", "b"] });
  });

  it("does nothing past either end or for an unknown agent", () => {
    expect(movedOrder(agents, "a", -1)).toBeNull();
    expect(movedOrder(agents, "x", 1)).toBeNull();
    expect(movedOrder(agents, "gone", 1)).toBeNull();
  });
});
