import { describe, expect, it } from "vite-plus/test";
import type { SidebarEntry } from "@/components/sidebar/types";
import { statusCounts, taskStatusItems } from "@/lib/task-status";

const MONOKU = { id: "w", name: "Monoku", color: "#33843F" };

const entry = (
  id: string,
  title: string,
  status: SidebarEntry["status"],
  project: string | null,
  extra: Partial<SidebarEntry> = {},
): SidebarEntry => ({
  id,
  title,
  status,
  openedAt: 0,
  kind: "task",
  workspace: MONOKU,
  project,
  ...extra,
});

const WORKSPACES: SidebarEntry[] = [
  entry("a", "Idle one", "idle", "nex"),
  entry("b", "Working one", "running", "nex"),
  entry("c", "Needs you", "waiting", "api"),
];

describe("taskStatusItems", () => {
  it("puts the tasks that need you first, then working, then idle", () => {
    expect(taskStatusItems(WORKSPACES, 0).map((item) => item.id)).toEqual(["c", "b", "a"]);
  });

  it("keeps the project name and drops the age of a task that needs you", () => {
    const [waiting, working] = taskStatusItems(WORKSPACES, 0);
    expect(waiting).toMatchObject({ project: "api", age: "" });
    expect(working).toMatchObject({ project: "nex", age: "now" });
  });
});

it("marks a task with a pending permission as needing you", () => {
  const items = taskStatusItems(WORKSPACES, 0, new Set(["a"]));
  expect(items.find((item) => item.id === "a")).toMatchObject({ status: "waiting", age: "" });
});

it("names a loose chat by its workspace and skips quiet automatic runs", () => {
  const items = taskStatusItems(
    [
      entry("chat", "Pitch notes", "idle", null, { kind: "chat" }),
      entry("check", "Inbox check", "idle", null, { kind: "chat", quiet: true }),
    ],
    0,
  );
  expect(items.map((item) => [item.id, item.project])).toEqual([["chat", "Monoku"]]);
});

describe("statusCounts", () => {
  it("counts each status", () => {
    expect(statusCounts(taskStatusItems(WORKSPACES, 0))).toEqual({
      working: 1,
      waiting: 1,
      idle: 1,
    });
  });
});
