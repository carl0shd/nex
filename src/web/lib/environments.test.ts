import { describe, expect, it } from "vite-plus/test";
import type { EnvironmentStatus } from "@native/environments/types";
import { engineDetail, engineView, formatTook, settingsEnvironments } from "@/lib/environments";

const STATUS: EnvironmentStatus = {
  engine: { installed: true, running: true, label: "OrbStack", app: "OrbStack", version: "28.3.3" },
  dns: { domain: "nex", owned: true, registered: true },
  blockedPorts: [],
  usage: { tasks: 2, running: 1 },
  legacyMachine: false,
};

describe("engine", () => {
  it("reads whether Docker is running, stopped or missing", () => {
    expect(engineView(STATUS)).toEqual({
      state: "running",
      label: "OrbStack",
      version: "28.3.3",
      canOpen: true,
    });
    const stopped = { ...STATUS, engine: { ...STATUS.engine, running: false, version: null } };
    expect(engineDetail(engineView(stopped))).toBe("Not running");
    const missing: EnvironmentStatus = {
      ...STATUS,
      engine: { installed: false, running: false, label: null, app: null, version: null },
    };
    expect(engineView(missing)).toMatchObject({
      state: "missing",
      label: "Docker",
      canOpen: false,
    });
  });

  it("formats how long something took", () => {
    expect(formatTook(4_200)).toBe("4s");
    expect(formatTook(125_000)).toBe("2 min 5s");
    expect(formatTook(120_000)).toBe("2 min");
  });
});

describe("settings", () => {
  it("shows the engine, addresses, blocked ports and the old machine", () => {
    expect(settingsEnvironments(STATUS, null)).toEqual({
      engine: engineView(STATUS),
      addresses: "registered",
      running: 1,
      opening: false,
      legacyMachine: false,
      removingLegacy: false,
    });
    const busy: EnvironmentStatus = {
      ...STATUS,
      dns: { ...STATUS.dns, registered: false },
      blockedPorts: [{ port: 5432, reason: "taken" }],
      legacyMachine: true,
    };
    expect(settingsEnvironments(busy, "repairing")).toMatchObject({
      addresses: "repairing",
      blocked: "Port 5432 is used by another app",
      legacyMachine: true,
    });
    const dev = { ...STATUS, dns: { ...STATUS.dns, owned: false } };
    expect(settingsEnvironments(dev, null).addresses).toBeNull();
  });
});
