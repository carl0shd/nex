import { describe, expect, it } from "vite-plus/test";
import type { TaskEnvState } from "@native/environments/types";
import { commandsLabel, commitsLabel, envControls } from "./mobile-actions";

const env = (status: TaskEnvState["status"], extra: Partial<TaskEnvState> = {}): TaskEnvState => ({
  sessionId: "s1",
  projectId: "p1",
  slug: "apple-pay",
  status,
  services: [
    {
      name: "web",
      state: "ready",
      address: null,
      url: null,
      localhostUrl: null,
      localPort: null,
      main: true,
      ports: [],
    },
    {
      name: "db",
      state: "ready",
      address: null,
      url: null,
      localhostUrl: null,
      localPort: null,
      main: false,
      ports: [],
    },
  ],
  steps: [],
  memoryMb: 0,
  usedGb: 0,
  lastActiveAt: 0,
  idle: false,
  ...extra,
});

const none = { off: false, configured: false };

describe("phone actions", () => {
  it("offers what each environment state allows", () => {
    expect(envControls(env("running"), none)).toMatchObject({
      label: "Running",
      tone: "green",
      pause: true,
      restart: true,
      resume: false,
      services: ["web", "db"],
    });
    expect(envControls(env("paused"), none)).toMatchObject({
      label: "Paused",
      resume: true,
      pause: false,
    });
    expect(envControls(env("failed"), none)).toMatchObject({ tone: "red", resume: true });
    expect(
      envControls(env("down", { down: { service: "db", code: 1, line: "" } }), none),
    ).toMatchObject({ label: "db stopped", restart: true });
    expect(envControls(undefined, { off: true, configured: true })).toMatchObject({
      label: "Off",
      start: true,
    });
    expect(envControls(env("none"), { off: false, configured: true })).toMatchObject({
      label: "Not started",
      start: true,
    });
    expect(envControls(undefined, none)).toBeNull();
    expect(envControls(env("none"), none)).toBeNull();
  });

  it("counts commits to push", () => {
    expect(commitsLabel({ commits: 3, onOrigin: true })).toBe("3 commits");
    expect(commitsLabel({ commits: 1, onOrigin: false })).toBe("1 commit");
    expect(commitsLabel({ commits: 0, onOrigin: true })).toBe("Pushed");
    expect(commitsLabel({ commits: 0, onOrigin: false })).toBeNull();
    expect(commitsLabel(null)).toBeNull();
  });

  it("names the quick commands", () => {
    expect(commandsLabel(["dev", "test"])).toBe("dev, test");
  });
});
