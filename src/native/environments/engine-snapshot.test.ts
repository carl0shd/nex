import { describe, expect, it } from "vite-plus/test";
import {
  ENGINE_FRESH_MS,
  engineEpoch,
  engineUsage,
  forgetEngine,
  freshEngine,
  isFresh,
  recordEngine,
} from "@native/environments/engine-snapshot";

const container = (name: string, state: string) => ({
  project: "nex-a",
  service: "web",
  state,
  exitCode: null,
  name,
});

describe("engineUsage", () => {
  it("counts containers and sums memory of this instance's projects", () => {
    const usage = engineUsage(
      {
        containers: [container("nex-a-web-1", "running"), container("nex-a-db-1", "exited")],
        memory: new Map([
          ["nex-a-web-1", 1024 ** 3],
          ["nexdev-b-web-1", 4 * 1024 ** 3],
          ["other", 8 * 1024 ** 3],
        ]),
      },
      "nex-",
    );
    expect(usage).toEqual({ containers: 2, running: 1, usedGb: 1 });
  });
});

describe("isFresh", () => {
  const snapshot = { at: 1_000, running: true, containers: [], memory: new Map() };

  it("trusts a snapshot younger than one tick", () => {
    expect(isFresh(snapshot, 1_000 + ENGINE_FRESH_MS - 1)).toBe(true);
    expect(isFresh(snapshot, 1_000 + ENGINE_FRESH_MS)).toBe(false);
    expect(isFresh(null, 1_000)).toBe(false);
  });

  it("refuses a snapshot from the future after a clock change", () => {
    expect(isFresh(snapshot, 500)).toBe(false);
  });
});

describe("recordEngine", () => {
  it("drops a result that started before the engine was forgotten", () => {
    forgetEngine();
    const before = engineEpoch();
    forgetEngine();
    recordEngine(before, true);
    expect(freshEngine()).toBeNull();
    recordEngine(engineEpoch(), true);
    expect(freshEngine()?.running).toBe(true);
    forgetEngine();
    expect(freshEngine()).toBeNull();
  });
});
