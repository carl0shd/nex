import { describe, expect, it } from "vite-plus/test";
import {
  buildLog,
  envProblemMessage,
  envProblems,
  isBuildFailure,
  lastLines,
} from "@native/environments/env-problem";
import type { TaskEnvService, TaskEnvState } from "@native/environments/types";

const service = (
  name: string,
  state: TaskEnvService["state"],
  detail?: string,
): TaskEnvService => ({
  name,
  state,
  ...(detail ? { detail } : {}),
  address: null,
  url: null,
  localhostUrl: null,
  localPort: null,
  main: false,
  ports: [],
});

const state = (patch: Partial<TaskEnvState>): TaskEnvState => ({
  sessionId: "s1",
  projectId: "p1",
  slug: "fix-login",
  status: "failed",
  services: [],
  steps: [],
  memoryMb: 0,
  usedGb: 0,
  lastActiveAt: 0,
  idle: false,
  ...patch,
});

const BUILD = "backend didn’t build: uv sync failed";

const SETUP_LOG = [
  "$ /usr/local/bin/container build --tag nex-pos-backend-compose-context:abc /tmp/compose",
  "#1 DONE",
  "$ /usr/local/bin/container build --tag nex-pos-backend:abc /code/pos/backend",
  "#16 ERROR: Repository not found.",
  "Error: failed to solve",
  `Failed: ${BUILD}`,
  "$ /usr/local/bin/container run --name nex-fix-login-redis",
].join("\n");

describe("environment problems", () => {
  it("groups services that failed for the same reason and skips the rest", () => {
    const failed = state({
      error: "5 services didn’t start",
      services: [
        service("postgres", "ready"),
        service("backend", "failed", BUILD),
        service("celeryworker", "failed", BUILD),
        service("frontend", "skipped", "Needs backend, which failed"),
        service("constructor", "failed", "ModuleNotFoundError: toteat.client"),
        service("migrate", "exited", "Finished"),
      ],
    });
    expect(envProblems(failed)).toEqual([
      { services: ["backend", "celeryworker"], detail: BUILD },
      { services: ["constructor"], detail: "ModuleNotFoundError: toteat.client" },
    ]);
    expect(envProblems(state({ status: "running" }))).toEqual([]);
  });

  it("reads a service that went down after starting", () => {
    const down = state({
      status: "down",
      down: { service: "backend", code: 1, line: "Connection refused" },
    });
    expect(envProblems(down)).toEqual([
      { services: ["backend"], detail: "exited with code 1: Connection refused" },
    ]);
  });

  it("takes the output of the service's own build from the setup log", () => {
    expect(buildLog(SETUP_LOG, "backend")).toEqual([
      "#16 ERROR: Repository not found.",
      "Error: failed to solve",
    ]);
    expect(buildLog(SETUP_LOG, "frontend")).toBeNull();
    expect(isBuildFailure(BUILD)).toBe(true);
    expect(isBuildFailure("exited with code 1: ModuleNotFoundError")).toBe(false);
    expect(lastLines("a\nb\n\n")).toEqual(["a", "b"]);
  });

  it("asks Claude to fix it with the error and its log", () => {
    const failed = state({ error: "1 service didn’t start: backend" });
    const message = envProblemMessage(
      failed,
      [{ services: ["backend", "celeryworker"], detail: BUILD }],
      new Map([["backend", ["#16 ERROR: Repository not found."]]]),
    );
    expect(message).toContain("didn’t start: 1 service didn’t start: backend");
    expect(message).toContain(`**backend, celeryworker**: ${BUILD}`);
    expect(message).toContain("```text\n#16 ERROR: Repository not found.\n```");
    expect(message).toContain("fix it in this task's worktree");
  });
});
