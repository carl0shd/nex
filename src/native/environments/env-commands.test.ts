import { describe, expect, it } from "vite-plus/test";
import { applyEnvCommandEvent, endRunningSteps, envActions, isBuilding } from "./env-commands";

const bash = (id: string, command: string, background = false) => ({
  type: "assistant",
  message: {
    content: [
      { type: "tool_use", id, name: "Bash", input: { command, run_in_background: background } },
    ],
  },
});

const result = (id: string, isError = false) => ({
  type: "user",
  message: { content: [{ type: "tool_result", tool_use_id: id, is_error: isError }] },
});

describe("environment steps from Claude's commands", () => {
  it("follows compose and dev server commands until their result", () => {
    let steps = applyEnvCommandEvent([], bash("a", "docker compose -p nex-x up -d --build"), 1);
    steps = applyEnvCommandEvent(steps, bash("b", "git status"), 2);
    expect(steps.map((step) => [step.label, step.state])).toEqual([
      ["Building and starting the services", "running"],
    ]);
    expect(isBuilding(steps)).toBe(true);
    steps = applyEnvCommandEvent(steps, result("a"), 3);
    expect(steps[0]?.state).toBe("done");
    expect(isBuilding(steps)).toBe(false);
  });

  it("follows a background build until Claude Code says it finished", () => {
    let steps = applyEnvCommandEvent([], bash("a", "docker compose -p nex-x build", true), 1);
    const started = {
      type: "user",
      message: {
        content: [
          {
            type: "tool_result",
            tool_use_id: "a",
            content: "Command running in background with ID: b7x",
          },
        ],
      },
    };
    steps = applyEnvCommandEvent(steps, started, 2);
    expect(steps[0]).toMatchObject({ state: "running", taskId: "b7x" });
    expect(isBuilding(steps)).toBe(true);
    const done = {
      type: "system",
      subtype: "task_notification",
      task_id: "b7x",
      status: "completed",
    };
    steps = applyEnvCommandEvent(steps, done, 3);
    expect(steps[0]?.state).toBe("done");
    const again = applyEnvCommandEvent([], bash("c", "docker compose build", true), 1);
    const failed = applyEnvCommandEvent(
      applyEnvCommandEvent(
        again,
        {
          ...started,
          message: {
            content: [
              {
                type: "tool_result",
                tool_use_id: "c",
                content: "running in background with ID: z1",
              },
            ],
          },
        },
        2,
      ),
      {
        type: "user",
        message: {
          content: [
            {
              type: "text",
              text: "<task-notification>\n<task-id>z1</task-id>\n<status>failed</status>",
            },
          ],
        },
      },
      3,
    );
    expect(failed[0]?.state).toBe("failed");
    expect(endRunningSteps(again)[0]?.state).toBe("failed");
  });

  it("ignores subagents and keeps a failed command", () => {
    const sub = { ...bash("a", "pnpm dev"), parent_tool_use_id: "t1" };
    expect(applyEnvCommandEvent([], sub, 1)).toEqual([]);
    const steps = applyEnvCommandEvent([], bash("b", "pnpm run dev"), 1);
    expect(applyEnvCommandEvent(steps, result("b", true), 2)[0]?.state).toBe("failed");
  });
});

describe("naming Claude's environment commands", () => {
  const labels = (command: string) => envActions(command).map((action) => action.label);

  it("names what a command does and skips the ones that only look", () => {
    expect(
      labels("ls -a; ls triton oberon 2>&1 | head -5; grep -n 'docker compose up' Makefile"),
    ).toEqual([]);
    expect(labels("docker context ls 2>&1; echo ---; docker compose -p nex-x ps")).toEqual([]);
    expect(
      labels("docker --context colima-nex compose -p nex-x -f a.yml up -d postgres redis"),
    ).toEqual(["Starting the services"]);
    expect(
      labels(
        "docker compose -p nex-x up -d && docker compose -p nex-x exec triton-django python manage.py migrate",
      ),
    ).toEqual(["Starting the services", "Running migrations"]);
    expect(labels("cd oberon && PORT=5180 pnpm dev")).toEqual(["Starting the dev server"]);
    expect(labels("make migrate")).toEqual(["Running migrations"]);
  });
});
