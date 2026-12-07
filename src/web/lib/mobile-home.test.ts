import { describe, expect, it } from "vite-plus/test";
import type {
  SidebarAgent,
  SidebarEntry,
  SidebarSections,
  WorkspaceMark,
} from "@/components/sidebar/types";
import {
  filterCounts,
  mobileHomeSections,
  rowMeta,
  waitingLine,
  type MobileHomeOptions,
} from "@/lib/mobile-home";

const NOW = Date.parse("2026-12-06T12:00:00Z");
const MONOKU: WorkspaceMark = { id: "w1", name: "Monoku", color: "#33843F" };
const OTHER: WorkspaceMark = { id: "w2", name: "Side", color: "#3366ff" };
const PERSONAL: WorkspaceMark = { id: "me", name: "Personal", color: "#888", personal: true };

const entry = (overrides: Partial<SidebarEntry>): SidebarEntry => ({
  id: "s1",
  title: "Add Apple Pay to checkout",
  status: "idle",
  openedAt: NOW - 2 * 60 * 60 * 1000,
  kind: "task",
  workspace: MONOKU,
  project: "storefront",
  ...overrides,
});

const agent = (overrides: Partial<SidebarAgent>): SidebarAgent => ({
  id: "a1",
  name: "Daily QA",
  icon: "bot",
  color: "var(--violet)",
  workspace: MONOKU,
  running: false,
  quiet: [],
  ...overrides,
});

const sections: SidebarSections = {
  needsYou: [entry({ id: "n1", title: "Fix the flaky cart totals test", status: "waiting" })],
  tasks: [
    entry({ id: "t1", status: "running" }),
    entry({ id: "t2", title: "Rate limit the public API", project: "api" }),
    entry({ id: "t3", title: "Side project task", workspace: OTHER, project: "side" }),
  ],
  chats: [
    entry({ id: "c1", kind: "chat", title: "How to version the public API", project: "api" }),
    entry({ id: "c2", kind: "chat", title: "Groceries", workspace: PERSONAL, project: null }),
    entry({ id: "c3", kind: "chat", title: "Loose question", project: null }),
  ],
  agents: [agent({}), agent({ id: "a2", name: "Side agent", workspace: OTHER })],
};

const options = (overrides: Partial<MobileHomeOptions> = {}): MobileHomeOptions => ({
  workspaceId: null,
  filter: "all",
  query: "",
  ...overrides,
});

const ids = (list: readonly { id: string }[]) => list.map((item) => item.id);

describe("mobile home", () => {
  it("shows everything when no workspace is picked", () => {
    const home = mobileHomeSections(sections, options());
    expect(ids(home.needsYou)).toEqual(["n1"]);
    expect(ids(home.tasks)).toEqual(["t1", "t2", "t3"]);
    expect(ids(home.chats)).toEqual(["c1", "c2", "c3"]);
    expect(ids(home.agents)).toEqual(["a1", "a2"]);
  });

  it("keeps one workspace, with Personal and its loose chats", () => {
    const home = mobileHomeSections(sections, options({ workspaceId: "w1" }));
    expect(ids(home.tasks)).toEqual(["t1", "t2"]);
    expect(ids(home.chats)).toEqual(["c1", "c2", "c3"]);
    expect(ids(home.agents)).toEqual(["a1"]);
  });

  it("filters by kind, keeping what needs you of that kind", () => {
    const tasks = mobileHomeSections(sections, options({ filter: "tasks" }));
    expect(ids(tasks.needsYou)).toEqual(["n1"]);
    expect(tasks.chats).toEqual([]);
    expect(tasks.agents).toEqual([]);
    const chats = mobileHomeSections(sections, options({ filter: "chats" }));
    expect(chats.needsYou).toEqual([]);
    expect(ids(chats.chats)).toEqual(["c1", "c2", "c3"]);
    const agents = mobileHomeSections(sections, options({ filter: "agents" }));
    expect(agents.tasks).toEqual([]);
    expect(ids(agents.agents)).toEqual(["a1", "a2"]);
  });

  it("searches titles, projects and agents, ignoring case and accents", () => {
    const byProject = mobileHomeSections(sections, options({ query: "API" }));
    expect(ids(byProject.tasks)).toEqual(["t2"]);
    expect(ids(byProject.chats)).toEqual(["c1"]);
    expect(ids(mobileHomeSections(sections, options({ query: "qa" })).agents)).toEqual(["a1"]);
    const accented = { ...sections, tasks: [entry({ id: "t9", title: "Revisión del pago" })] };
    expect(ids(mobileHomeSections(accented, options({ query: "revision" })).tasks)).toEqual(["t9"]);
  });

  it("counts the chips from what the workspace and search leave", () => {
    expect(filterCounts(sections, options())).toEqual({ all: 7, tasks: 4, chats: 3, agents: 2 });
    expect(filterCounts(sections, options({ workspaceId: "w1" }))).toEqual({
      all: 6,
      tasks: 3,
      chats: 3,
      agents: 1,
    });
  });

  it("never lists a row that needs you in its own section", () => {
    const home = mobileHomeSections(sections, options());
    const settled = new Set([...ids(home.tasks), ...ids(home.chats)]);
    for (const id of ids(home.needsYou)) expect(settled.has(id)).toBe(false);
  });
});

describe("mobile row meta", () => {
  it("shows project, branch and age for an idle task", () => {
    expect(rowMeta(entry({}), { branch: "apple-pay", now: NOW })).toEqual({
      parts: ["storefront", "apple-pay", "2h"],
    });
  });

  it("leaves the age out while a task works", () => {
    expect(rowMeta(entry({ status: "running" }), { branch: "apple-pay", now: NOW })).toEqual({
      parts: ["storefront", "apple-pay"],
    });
  });

  it("names the agent or the workspace of a chat", () => {
    expect(
      rowMeta(
        entry({
          kind: "chat",
          project: null,
          agent: { id: "a", name: "Release notes", icon: "x", color: "y" },
        }),
        { now: NOW },
      ).parts,
    ).toEqual(["Release notes", "2h"]);
    expect(rowMeta(entry({ kind: "chat", project: null }), { now: NOW }).parts).toEqual([
      "Monoku",
      "2h",
    ]);
  });

  it("says what a waiting row wants", () => {
    const waiting = entry({ status: "waiting" });
    expect(
      rowMeta(waiting, {
        now: NOW,
        waiting: { tool: "Bash", title: "Claude wants to run a command", subject: "pnpm vitest" },
      }),
    ).toEqual({ parts: ["storefront", "wants to run"], code: "pnpm vitest" });
    expect(
      rowMeta(waiting, {
        now: NOW,
        waiting: { tool: "Edit", title: "Claude wants to edit a file", subject: "a.ts" },
      }),
    ).toEqual({ parts: ["storefront", "wants to edit a file"] });
    expect(waitingLine({ tool: "AskUserQuestion", title: null })).toBe("has a question");
    expect(waitingLine({ tool: "ExitPlanMode", title: null })).toBe("has a plan for you");
    expect(waitingLine({ tool: null, title: null }, true)).toBe("found something");
    expect(waitingLine({ tool: null, title: null })).toBe("needs you");
  });
});
