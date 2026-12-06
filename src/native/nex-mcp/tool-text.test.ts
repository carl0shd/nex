import { describe, expect, it } from "vite-plus/test";
import type { TaskEnvState } from "@native/environments/types";
import { countArg, sameName, stringArg } from "@native/nex-mcp/args";
import { nexToolsNote } from "@native/nex-mcp/note";
import {
  appendNote,
  cleanTitle,
  commandsText,
  envStatusText,
  handoffSlug,
  nameCandidates,
  tailText,
  taskInfoText,
  terminalLines,
} from "@native/nex-mcp/tool-text";

const ESC = String.fromCharCode(27);
const BEL = String.fromCharCode(7);

describe("terminal output", () => {
  it("drops colors, titles and redrawn progress", () => {
    const raw = `${ESC}]0;pnpm dev${BEL}\r\n${ESC}[32m✓ ready${ESC}[0m in 300ms\r\n10%\r50%\r100%\r\n\r\n`;
    expect(terminalLines(raw)).toEqual(["✓ ready in 300ms", "100%"]);
  });

  it("keeps the last lines and says how many it left out", () => {
    expect(tailText(["a", "b", "c"], 2)).toBe("… 1 earlier lines\nb\nc");
    expect(tailText(["a", "b"], 5)).toBe("a\nb");
  });
});

describe("notes and titles", () => {
  it("appends a paragraph", () => {
    expect(appendNote("", "First")).toBe("First\n");
    expect(appendNote("# Notes\n\n- one\n\n", "- two")).toBe("# Notes\n\n- one\n\n- two\n");
  });

  it("cleans titles to one short line", () => {
    expect(cleanTitle("  Fix   the\ncheckout  ")).toBe("Fix the checkout");
    expect(cleanTitle("x".repeat(100))).toHaveLength(80);
  });
});

describe("handoff names", () => {
  it("slugs a title in English or Spanish", () => {
    expect(handoffSlug("Fix the expired coupon in checkout")).toBe("fix-expired-coupon-checkout");
    expect(handoffSlug("Arreglar el parpadeo del sidebar")).toBe("arreglar-parpadeo-sidebar");
    expect(handoffSlug("¿?")).toBe("task-from-chat");
  });

  it("numbers the name until one is free", () => {
    const names = nameCandidates("fix-tax");
    expect([names.next().value, names.next().value, names.next().value]).toEqual([
      "fix-tax",
      "fix-tax-2",
      "fix-tax-3",
    ]);
  });
});

describe("environment status", () => {
  const state: TaskEnvState = {
    sessionId: "s1",
    projectId: "p1",
    slug: "fix-tax",
    status: "down",
    services: [
      {
        name: "web",
        state: "ready",
        address: "fix-tax.nex",
        url: "http://fix-tax.nex",
        localhostUrl: null,
        localPort: 5173,
        main: true,
        ports: [5173],
      },
      {
        name: "api",
        state: "exited",
        detail: "exit 1",
        address: null,
        url: null,
        localhostUrl: null,
        localPort: null,
        main: false,
        ports: [],
      },
    ],
    steps: [],
    memoryMb: 512,
    usedGb: 0,
    lastActiveAt: 0,
    idle: false,
    down: { service: "api", code: 1, line: "Error: no database" },
    blockedPorts: [{ port: 5432, reason: "taken" }],
  };

  it("describes the status, each service and blocked ports", () => {
    expect(envStatusText(state)).toBe(
      [
        "Status: api stopped with code 1: Error: no database",
        "Services:",
        "- web: ready · http://fix-tax.nex · localhost:5173 · main",
        "- api: exited (exit 1)",
        "Ports:",
        "- localhost:5432 is used by another app",
      ].join("\n"),
    );
  });

  it("explains why a start waits", () => {
    const waiting: TaskEnvState = {
      ...state,
      status: "queued",
      services: [],
      blockedPorts: [],
      waiting: { reason: "count", running: 3, max: 3, usedGb: 4, budgetGb: 8 },
    };
    expect(envStatusText(waiting)).toBe(
      "Status: waiting to start, because 3 of 3 environments already run",
    );
  });
});

describe("tool listings", () => {
  it("lists quick commands with their state", () => {
    expect(
      commandsText([
        { name: "dev", command: "pnpm dev", running: true, port: 5173 },
        { name: "test", command: "pnpm test", running: false, port: null },
        { name: "Setup", command: null, running: true, port: null },
      ]),
    ).toBe(
      [
        "- dev: pnpm dev · running on localhost:5173",
        "- test: pnpm test · not running",
        "- Setup (terminal) · running",
      ].join("\n"),
    );
    expect(commandsText([])).toBe("This project has no quick commands.");
  });

  it("describes a task and a loose chat", () => {
    const task = taskInfoText({
      title: "Fix tax",
      kind: "worktree",
      workspace: "Acme",
      project: { name: "shop", path: "/code/shop" },
      branch: "feat/fix-tax",
      baseBranch: "main",
      folder: "/code/shop/.worktrees/fix-tax",
      parent: null,
      agent: null,
      automatic: null,
    });
    expect(task).toContain("Kind: task in a git worktree of its own");
    expect(task).toContain("Branch: feat/fix-tax, from main");
    const chat = taskInfoText({
      title: "",
      kind: "chat",
      workspace: null,
      project: null,
      branch: "",
      baseBranch: "",
      folder: "/nex/chats/w1/c1",
      parent: 'another conversation, "Weekly report"',
      agent: "Reporter",
      automatic: "on a schedule, late",
    });
    expect(chat.split("\n")).toEqual([
      "Title: untitled",
      "Kind: chat",
      "Project: none",
      "Working folder: /nex/chats/w1/c1",
      "Agent: Reporter",
      'Started by: another conversation, "Weekly report"',
      "Automatic run: on a schedule, late",
    ]);
  });
});

describe("tool arguments", () => {
  it("reads strings and bounded counts", () => {
    expect(stringArg({ name: "  dev " }, "name")).toBe("dev");
    expect(stringArg({ name: 3 }, "name")).toBe("");
    expect(countArg({}, "tail", 80, 400)).toBe(80);
    expect(countArg({ tail: 9000 }, "tail", 80, 400)).toBe(400);
    expect(countArg({ tail: -2 }, "tail", 80, 400)).toBe(1);
    expect(sameName("Dev ", "dev")).toBe(true);
  });
});

describe("nex tools note", () => {
  it("offers handoff to chats and the environment to tasks", () => {
    expect(nexToolsNote("chat")).toContain("handoff");
    expect(nexToolsNote("chat")).not.toContain("env_status");
    expect(nexToolsNote("worktree")).toContain("env_status");
    expect(nexToolsNote("folder")).toBe(nexToolsNote("worktree"));
  });
});
