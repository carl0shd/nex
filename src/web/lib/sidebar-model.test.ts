import { describe, expect, it } from "vite-plus/test";
import type { Project, Session, Workspace } from "@native/db/types";
import {
  buildSidebar,
  inboxGroups,
  shortAge,
  shownSessions,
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

describe("inboxGroups", () => {
  const task = (
    id: string,
    status: "running" | "waiting" | "idle",
    openedAt: number,
    minimized = false,
  ) => ({
    id,
    title: id,
    status,
    openedAt,
    ...(minimized ? { minimized } : {}),
  });

  it("groups tasks by status with their workspace and project", () => {
    const groups = inboxGroups([
      {
        id: "w1",
        name: "Monoku",
        color: "#33843F",
        expanded: false,
        projects: [
          { name: "nex", tasks: [task("a", "waiting", 1), task("b", "idle", 1)] },
          { name: "api", tasks: [task("c", "running", 1)] },
        ],
      },
    ]);
    expect(groups.waiting.map((item) => item.id)).toEqual(["a"]);
    expect(groups.running[0]).toMatchObject({
      id: "c",
      project: "api",
      workspace: { name: "Monoku" },
    });
    expect(groups.idle.map((item) => item.id)).toEqual(["b"]);
  });

  it("keeps the tasks' own order, minimized ones included", () => {
    const groups = inboxGroups([
      {
        id: "w1",
        name: "Monoku",
        color: "#33843F",
        expanded: true,
        projects: [
          {
            name: "nex",
            tasks: [
              task("first", "idle", 1),
              task("hidden", "idle", 9, true),
              task("last", "idle", 5),
            ],
          },
        ],
      },
    ]);
    expect(groups.idle.map((item) => item.id)).toEqual(["first", "hidden", "last"]);
  });
});
