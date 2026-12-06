import { describe, expect, it } from "vite-plus/test";
import type { Session } from "@native/db/types";
import { awaitsUser, seesRun } from "@native/saved-agents/quiet-runs";

type RunFields = Pick<Session, "runTrigger" | "runResult" | "runSeen" | "archived">;

const run = (fields: Partial<RunFields> = {}): RunFields => ({
  runTrigger: "interval",
  runResult: null,
  runSeen: false,
  archived: false,
  ...fields,
});

describe("awaitsUser", () => {
  it("holds an automatic run that asked for the user until it is seen", () => {
    expect(awaitsUser(run({ runResult: "attention" }))).toBe(true);
    expect(awaitsUser(run({ runResult: "attention", runSeen: true }))).toBe(false);
    expect(awaitsUser(run({ runResult: "attention", archived: true }))).toBe(false);
  });

  it("ignores quiet, unjudged and manual runs", () => {
    expect(awaitsUser(run({ runResult: "quiet" }))).toBe(false);
    expect(awaitsUser(run())).toBe(false);
    expect(awaitsUser(run({ runTrigger: "manual", runResult: "attention" }))).toBe(false);
  });
});

describe("seesRun", () => {
  it("marks a run that asked for the user as seen when it is opened", () => {
    expect(seesRun(run({ runResult: "attention" }), "opened")).toBe(true);
  });

  it("keeps a quiet run collapsed when it is only looked at", () => {
    expect(seesRun(run({ runResult: "quiet" }), "opened")).toBe(false);
    expect(seesRun(run({ runResult: "quiet" }), "answered")).toBe(true);
  });

  it("does nothing for manual chats or runs already seen", () => {
    expect(seesRun(run({ runTrigger: "manual" }), "answered")).toBe(false);
    expect(seesRun(run({ runResult: "attention", runSeen: true }), "answered")).toBe(false);
  });
});
