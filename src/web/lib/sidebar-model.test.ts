import { describe, expect, it } from "vite-plus/test";
import type { Project, SavedAgent, Session, Workspace } from "@native/db/types";
import {
  IDLE_SHOWN,
  archivedChats,
  buildSidebar,
  collapseIdle,
  shortAge,
  shownSessions,
  sidebarEntries,
  sidebarSections,
  stripSessions,
  taskStatus,
} from "@/lib/sidebar-model";

const NOW = Date.parse("2026-10-28T12:00:00Z");

const workspace = (overrides: Partial<Workspace>): Workspace => ({
  id: "w1",
  name: "Monoku",
  color: "#33843F",
  icon: "",
  customImage: null,
  sortOrder: 0,
  archived: false,
  collapsed: false,
  brain: null,
  kind: "team",
  createdAt: "",
  ...overrides,
});

const project = (overrides: Partial<Project>): Project => ({
  id: "p1",
  workspaceId: "w1",
  kind: "code",
  name: "nex",
  path: "~/code/nex",
  branchPrefix: "feat/",
  baseBranch: "",
  pullBase: true,
  setup: null,
  environment: null,
  quickCommands: [],
  brain: null,
  sortOrder: 0,
  createdAt: "",
  ...overrides,
});

const session = (overrides: Partial<Session>): Session => ({
  id: "s1",
  projectId: "p1",
  agentId: null,
  accountId: null,
  name: "fix-login-redirect",
  title: "Fix login redirect param",
  branch: "feat/fix-login-redirect",
  baseBranch: "main",
  worktreePath: "",
  notesPath: "",
  symlinks: [],
  status: "active",
  opens: 1,
  createdAt: "",
  lastOpened: "2026-10-28T11:48:00Z",
  diffVisible: false,
  notesVisible: false,
  verticalLayout: null,
  horizontalLayout: null,
  sortOrder: 0,
  width: 600,
  envSlug: "",
  envOff: false,
  minimized: false,
  kind: "worktree",
  parentId: null,
  savedAgentId: null,
  runTrigger: null,
  runResult: null,
  runLate: false,
  runSeen: false,
  archived: false,
  archivedAt: null,
  ...overrides,
});

describe("shortAge", () => {
  it("uses the compact sidebar form", () => {
    expect(shortAge(NOW - 30_000, NOW)).toBe("now");
    expect(shortAge(NOW - 12 * 60_000, NOW)).toBe("12m");
    expect(shortAge(NOW - 3 * 3_600_000, NOW)).toBe("3h");
    expect(shortAge(NOW - 2 * 86_400_000, NOW)).toBe("2d");
  });
});

describe("taskStatus", () => {
  it("prefers waiting over running over idle", () => {
    expect(taskStatus(["running", "waiting"])).toBe("waiting");
    expect(taskStatus(["idle", "running"])).toBe("running");
    expect(taskStatus([null])).toBe("idle");
    expect(taskStatus([])).toBe("idle");
  });
});

describe("buildSidebar", () => {
  it("nests projects and open tasks in order and hides archived workspaces", () => {
    const result = buildSidebar({
      workspaces: [
        workspace({ id: "w2", name: "Personal", sortOrder: 1, collapsed: true }),
        workspace({}),
        workspace({ id: "w3", archived: true }),
      ],
      projects: [project({ id: "p2", name: "api", sortOrder: 1 }), project({})],
      sessions: [
        session({ id: "s2", name: "Closed", status: "done" }),
        session({ id: "s3", projectId: "p2", name: "Rename users" }),
        session({}),
      ],
      terminals: [{ sessionId: "s3", type: "agent", status: "waiting" }],
    });

    expect(result.map((item) => [item.name, item.expanded])).toEqual([
      ["Monoku", true],
      ["Personal", false],
    ]);
    expect(result[0].projects.map((item) => item.name)).toEqual(["nex", "api"]);
    expect(result[0].projects[0].tasks).toEqual([
      {
        id: "s1",
        title: "Fix login redirect param",
        status: "idle",
        openedAt: Date.parse("2026-10-28T11:48:00Z"),
      },
    ]);
    expect(result[0].projects[1].tasks[0]).toMatchObject({ status: "waiting" });
  });

  it("ignores shell terminals when reading the agent state", () => {
    const result = buildSidebar({
      workspaces: [workspace({})],
      projects: [project({})],
      sessions: [session({})],
      terminals: [{ sessionId: "s1", type: "shell", status: "running" }],
    });
    expect(result[0].projects[0].tasks[0].status).toBe("idle");
  });
});

describe("shownSessions", () => {
  const source = {
    workspaces: [workspace({}), workspace({ id: "w2", archived: true })],
    projects: [project({}), project({ id: "p2", workspaceId: "w2" })],
    sessions: [
      session({}),
      session({ id: "s2", minimized: true }),
      session({ id: "s3", status: "done" }),
      session({ id: "s4", projectId: "p2" }),
    ],
  };

  it("leaves out finished tasks and the tasks of hidden workspaces", () => {
    expect(shownSessions(source).map((item) => item.id)).toEqual(["s1", "s2"]);
  });

  it("keeps minimized tasks out of the strip", () => {
    expect(stripSessions(source).map((item) => item.id)).toEqual(["s1"]);
  });

  it("counts chats of a workspace's hidden general project", () => {
    const general = [
      project({ id: "g1", kind: "general" }),
      project({ id: "g2", workspaceId: "w2", kind: "general" }),
    ];
    const chats = [
      ...source.sessions,
      session({ id: "c1", projectId: "g1", kind: "chat" }),
      session({ id: "c2", projectId: "g2", kind: "chat" }),
    ];
    const shown = shownSessions({ ...source, generalProjects: general, sessions: chats });
    expect(shown.map((item) => item.id)).toEqual(["s1", "s2", "c1"]);
    expect(shownSessions({ ...source, sessions: chats }).map((item) => item.id)).toEqual([
      "s1",
      "s2",
    ]);
  });

  it("marks minimized tasks in the sidebar", () => {
    const tasks = buildSidebar({ ...source, terminals: [] })[0].projects[0].tasks;
    expect(tasks.map((task) => task.minimized)).toEqual([undefined, true]);
  });
});

const savedAgent = (overrides: Partial<SavedAgent>): SavedAgent => ({
  id: "a1",
  workspaceId: "w1",
  name: "Facturación",
  icon: "receipt",
  color: "#d89c32",
  instructions: "",
  model: "",
  effort: "",
  mode: "",
  mcpServers: null,
  projectId: null,
  accountId: null,
  sortOrder: 0,
  createdAt: "",
  updatedAt: "",
  ...overrides,
});

describe("stripSessions", () => {
  it("keeps automatic runs that found nothing out of the strip", () => {
    const sessions = [
      session({}),
      session({ id: "q", kind: "chat", runTrigger: "schedule", runResult: "quiet" }),
      session({ id: "m", kind: "chat", runTrigger: "manual", runResult: "quiet" }),
      session({ id: "n", kind: "chat", runTrigger: "interval", runResult: "attention" }),
      session({ id: "r", kind: "chat", runTrigger: "interval", runResult: "quiet", runSeen: true }),
    ];
    const strip = stripSessions({ workspaces: [workspace({})], projects: [project({})], sessions });
    expect(strip.map((item) => item.id)).toEqual(["s1", "m", "n", "r"]);
  });
});

describe("sidebarEntries", () => {
  const general = project({ id: "g1", kind: "general", name: "General" });

  it("names the place of tasks, project chats and loose chats", () => {
    const entries = sidebarEntries({
      workspaces: [workspace({})],
      projects: [project({})],
      generalProjects: [general],
      sessions: [
        session({ id: "t", sortOrder: 2 }),
        session({ id: "pc", kind: "chat", sortOrder: 1 }),
        session({ id: "lc", kind: "chat", projectId: "g1", sortOrder: 0 }),
      ],
      terminals: [{ sessionId: "pc", type: "agent", status: "running" }],
    });
    expect(entries.map((entry) => [entry.id, entry.kind, entry.project, entry.status])).toEqual([
      ["lc", "chat", null, "idle"],
      ["pc", "chat", "nex", "running"],
      ["t", "task", "nex", "idle"],
    ]);
    expect(entries[0].workspace).toMatchObject({ id: "w1", name: "Monoku" });
  });

  it("lists personal chats first, under the personal place", () => {
    const personal = workspace({ id: "wp", name: "Personal", kind: "personal" });
    const entries = sidebarEntries({
      workspaces: [workspace({})],
      personalWorkspace: personal,
      projects: [project({})],
      generalProjects: [general, project({ id: "gp", kind: "general", workspaceId: "wp" })],
      sessions: [
        session({ id: "t", sortOrder: 0 }),
        session({ id: "mine", kind: "chat", projectId: "gp", sortOrder: 5 }),
      ],
      terminals: [],
    });
    expect(entries.map((entry) => entry.id)).toEqual(["mine", "t"]);
    expect(entries[0].workspace).toMatchObject({ id: "wp", personal: true });
  });

  it("treats sessions without a kind as tasks", () => {
    const legacy = { ...session({}), kind: undefined } as unknown as Session;
    const [entry] = sidebarEntries({
      workspaces: [workspace({})],
      projects: [project({})],
      sessions: [legacy],
      terminals: [],
    });
    expect(entry.kind).toBe("task");
  });

  it("marks a pending permission or an automatic run that needs you as waiting", () => {
    const entries = sidebarEntries({
      workspaces: [workspace({})],
      projects: [project({})],
      sessions: [
        session({ id: "asks" }),
        session({ id: "found", kind: "chat", runTrigger: "schedule", runResult: "attention" }),
        session({ id: "calm" }),
      ],
      terminals: [],
      asking: new Set(["asks"]),
    });
    expect(entries.map((entry) => entry.status)).toEqual(["waiting", "waiting", "idle"]);
  });

  it("lets an automatic run leave Needs you once the user has seen it", () => {
    const [entry] = sidebarEntries({
      workspaces: [workspace({})],
      projects: [project({})],
      sessions: [
        session({
          kind: "chat",
          runTrigger: "schedule",
          runResult: "attention",
          runSeen: true,
        }),
      ],
      terminals: [],
    });
    expect(entry.status).toBe("idle");
  });

  it("carries the saved agent and the automatic run marks", () => {
    const [entry] = sidebarEntries({
      workspaces: [workspace({})],
      projects: [project({})],
      sessions: [
        session({
          kind: "chat",
          savedAgentId: "a1",
          runTrigger: "interval",
          runResult: "quiet",
          runLate: true,
        }),
      ],
      terminals: [],
      savedAgents: [savedAgent({})],
    });
    expect(entry).toMatchObject({
      agent: { id: "a1", name: "Facturación", icon: "receipt" },
      automatic: true,
      late: true,
      quiet: true,
    });
  });
});

describe("sidebarSections", () => {
  const source = {
    workspaces: [workspace({}), workspace({ id: "w2", name: "Hidden", archived: true })],
    projects: [project({})],
    generalProjects: [project({ id: "g1", kind: "general" })],
    savedAgents: [
      savedAgent({ id: "a2", name: "Soporte", sortOrder: 1 }),
      savedAgent({}),
      savedAgent({ id: "a3", workspaceId: "w2" }),
    ],
    sessions: [
      session({ id: "task" }),
      session({ id: "waiting-task" }),
      session({ id: "chat", kind: "chat", projectId: "g1" }),
      session({ id: "agent-chat", kind: "chat", savedAgentId: "a1" }),
      session({
        id: "quiet",
        kind: "chat",
        savedAgentId: "a1",
        runTrigger: "schedule",
        runResult: "quiet",
      }),
      session({
        id: "orphan-quiet",
        kind: "chat",
        savedAgentId: "gone",
        runTrigger: "interval",
        runResult: "quiet",
      }),
    ],
    terminals: [
      { sessionId: "waiting-task", type: "agent" as const, status: "waiting" as const },
      { sessionId: "agent-chat", type: "agent" as const, status: "running" as const },
    ],
  };

  it("moves waiting items to needs you and keeps the rest in one list, in session order", () => {
    const sections = sidebarSections(source);
    expect(sections.needsYou.map((entry) => entry.id)).toEqual(["waiting-task"]);
    expect(sections.conversations.map((entry) => entry.id)).toEqual([
      "task",
      "chat",
      "agent-chat",
      "orphan-quiet",
    ]);
  });

  it("keeps a conversation in place when it moves to a branch", () => {
    const sessions = [
      session({ id: "first", kind: "chat", branch: "", sortOrder: 0 }),
      session({ id: "second", kind: "chat", branch: "", sortOrder: 1 }),
    ];
    const before = sidebarSections({ ...source, sessions, terminals: [] });
    const after = sidebarSections({
      ...source,
      sessions: [{ ...sessions[0], kind: "worktree", branch: "feat/fix-tax" }, sessions[1]],
      terminals: [],
    });
    expect(before.conversations.map((entry) => entry.id)).toEqual(["first", "second"]);
    expect(after.conversations.map((entry) => [entry.id, entry.branched])).toEqual([
      ["first", true],
      ["second", undefined],
    ]);
  });

  it("lists the agents of shown workspaces with their quiet runs", () => {
    const { agents } = sidebarSections(source);
    expect(agents.map((agent) => [agent.id, agent.running])).toEqual([
      ["a1", true],
      ["a2", false],
    ]);
    expect(agents[0].quiet.map((entry) => entry.id)).toEqual(["quiet"]);
    expect(agents[0].workspace.name).toBe("Monoku");
  });
});

describe("collapseIdle", () => {
  const entries = (count: number, status: "idle" | "running" = "idle") =>
    Array.from({ length: count }, (_, index) => ({ id: `${status}-${index}`, status }));

  it("keeps everything while the idle ones fit", () => {
    expect(collapseIdle(entries(IDLE_SHOWN), false).hidden).toBe(0);
  });

  it("hides the idle ones past the limit but never the busy ones", () => {
    const all = [...entries(IDLE_SHOWN + 3), ...entries(2, "running")];
    const { shown, hidden } = collapseIdle(all, false);
    expect(hidden).toBe(3);
    expect(shown).toHaveLength(IDLE_SHOWN + 2);
    expect(shown.slice(-2).map((entry) => entry.status)).toEqual(["running", "running"]);
    expect(collapseIdle(all, true).shown).toHaveLength(all.length);
  });
});

describe("archivedChats", () => {
  it("lists closed chats newest first, by their place, outside hidden workspaces", () => {
    const chats = archivedChats(
      {
        workspaces: [workspace({}), workspace({ id: "w2", archived: true })],
        projects: [project({}), project({ id: "p2", workspaceId: "w2" })],
        generalProjects: [project({ id: "g1", kind: "general", name: "General" })],
      },
      [
        session({ id: "old", kind: "chat", projectId: "g1", archivedAt: "2026-12-01 10:00:00" }),
        session({ id: "new", kind: "chat", archivedAt: "2026-12-04 10:00:00" }),
        session({ id: "hidden", kind: "chat", projectId: "p2", archivedAt: "2026-12-05 10:00:00" }),
        session({ id: "task", archivedAt: "2026-12-05 10:00:00" }),
      ],
    );
    expect(chats.map((chat) => [chat.id, chat.project])).toEqual([
      ["new", "nex"],
      ["old", null],
    ]);
  });
});
