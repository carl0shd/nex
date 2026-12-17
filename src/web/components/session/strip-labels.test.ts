import { describe, expect, it } from "vite-plus/test";
import type { TaskEnvService, TaskEnvState } from "@native/environments/types";
import {
  connectorState,
  connectorsLabel,
  envChipLabel,
  needsAttention,
  sortConnectors,
  sqliteTime,
  stripSummary,
} from "@/components/session/strip-labels";

const web = {
  name: "web",
  state: "ready",
  address: "taska.nex",
  url: "http://taska.nex",
  localhostUrl: null,
  localPort: null,
  main: true,
  ports: [5173],
} as TaskEnvService;
const db = { ...web, name: "db", url: null, address: null, main: false } as TaskEnvService;

const env = (patch: Partial<TaskEnvState>) =>
  ({ sessionId: "s1", status: "running", services: [web, db], ...patch }) as TaskEnvState;

describe("envChipLabel", () => {
  it("names the main address and counts services", () => {
    expect(envChipLabel(env({}))).toEqual({
      tone: "green",
      host: "taska.nex",
      detail: "2 services",
    });
  });

  it("says why an environment isn't running", () => {
    expect(envChipLabel(env({ status: "paused" }))?.detail).toBe("paused");
    expect(envChipLabel(env({ status: "starting", steps: [] }))?.tone).toBe("orange");
    expect(envChipLabel(env({ status: "failed" }))).toMatchObject({ tone: "red" });
    expect(
      envChipLabel(env({ status: "down", down: { service: "db" } as TaskEnvState["down"] }))
        ?.detail,
    ).toBe("db stopped");
  });

  it("falls back to a generic name without an address", () => {
    expect(envChipLabel(env({ services: [db] }))?.host).toBe("Environment");
  });

  it("shows nothing for a task without an environment", () => {
    expect(envChipLabel(env({ status: "none" }))).toBeNull();
  });
});

describe("connectors", () => {
  it("maps server states to what the user can do", () => {
    expect(connectorState({ status: "connected" })).toBe("connected");
    expect(connectorState({ status: "needs-auth" })).toBe("sign-in");
    expect(connectorState({ status: "failed" })).toBe("reconnect");
    expect(connectorState({ status: "disabled" })).toBe("off");
    expect(connectorState({ status: "pending" })).toBe("connecting");
  });

  it("flags servers that need the user", () => {
    expect(needsAttention([{ status: "connected" }, { status: "needs-auth" }])).toBe(true);
    expect(needsAttention([{ status: "connected" }, { status: "disabled" }])).toBe(false);
  });

  it("counts in words", () => {
    expect(connectorsLabel(1)).toBe("1 connector");
    expect(connectorsLabel(3)).toBe("3 connectors");
  });
});

describe("stripSummary", () => {
  const start = Date.UTC(2026, 11, 5, 9, 0);

  it("joins the spend and the age", () => {
    expect(stripSummary(1.2, start, start + 12 * 60_000)).toBe("$1.20 · 12m");
  });

  it("leaves out what it doesn't know", () => {
    expect(stripSummary(null, start, start + 12 * 60_000)).toBe("12m");
    expect(stripSummary(0.42, Number.NaN, start)).toBe("$0.42");
  });
});

describe("sqliteTime", () => {
  it("reads SQLite's UTC timestamps", () => {
    expect(sqliteTime("2026-12-05 09:00:00")).toBe(Date.UTC(2026, 11, 5, 9, 0));
    expect(sqliteTime("2026-12-05T09:00:00.000Z")).toBe(Date.UTC(2026, 11, 5, 9, 0));
  });
});

describe("sortConnectors", () => {
  it("lists connected first and keeps the order within each state", () => {
    const connectors = [
      { name: "figma", state: "sign-in" },
      { name: "github", state: "connected" },
      { name: "fusion", state: "reconnect" },
      { name: "notion", state: "sign-in" },
      { name: "nex", state: "connected" },
    ] as const;
    expect(sortConnectors(connectors).map((connector) => connector.name)).toEqual([
      "github",
      "nex",
      "fusion",
      "figma",
      "notion",
    ]);
  });
});
