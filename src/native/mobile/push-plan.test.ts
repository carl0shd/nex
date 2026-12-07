import { describe, expect, it } from "vite-plus/test";
import {
  hiddenProjectIds,
  isPushEndpoint,
  newAttentionRuns,
  newlyNeedingYou,
  pushKindFor,
  pushPayload,
  shouldPush,
  type PushKind,
  type RunSession,
} from "./push-plan";

const session = { id: "s1", title: "Fix the flaky cart totals test", name: "fix-cart" };

const run = (overrides: Partial<RunSession> = {}): RunSession => ({
  id: "r1",
  projectId: "p1",
  runTrigger: "schedule",
  runResult: "attention",
  runSeen: false,
  archived: false,
  ...overrides,
});

const push = { endpoint: "https://web.push.apple.com/x", keys: { p256dh: "k", auth: "a" } };

describe("push payloads", () => {
  it("uses the session title and one fixed line per kind", () => {
    const bodies: Record<PushKind, string> = {
      needsYou: "Needs you · wants to run a command",
      question: "Has a question for you",
      done: "Finished",
      attention: "Daily QA found something",
    };
    for (const [kind, body] of Object.entries(bodies) as [PushKind, string][]) {
      expect(pushPayload(kind, session, { tool: "Bash", agentName: "Daily QA" })).toEqual({
        title: "Fix the flaky cart totals test",
        body,
        sessionId: "s1",
      });
    }
  });

  it("never carries the command, the question or any code", () => {
    const payloads = [
      pushPayload("needsYou", session, { tool: "Bash" }),
      pushPayload("question", session, { tool: "AskUserQuestion" }),
      pushPayload("needsYou", session, { tool: "Edit" }),
      pushPayload("attention", session, { agentName: "QA\n`rm -rf ~`" }),
    ];
    for (const payload of payloads) {
      expect(payload.body).not.toMatch(/[`$]|pnpm|vitest|rm -rf/);
      expect(Object.keys(payload).sort()).toEqual(["body", "sessionId", "title"]);
    }
  });

  it("names what kind of thing the agent wants without reading its input", () => {
    expect(pushPayload("needsYou", session, { tool: "Edit" }).body).toBe(
      "Needs you · wants to edit a file",
    );
    expect(pushPayload("needsYou", session, { tool: "ExitPlanMode" }).body).toBe(
      "Needs you · has a plan ready",
    );
    expect(pushPayload("needsYou", session, { tool: "mcp__nex__agent_run" }).body).toBe(
      "Needs you · wants your go-ahead",
    );
    expect(pushKindFor("AskUserQuestion")).toBe("question");
    expect(pushKindFor("Bash")).toBe("needsYou");
  });

  it("falls back to the name, keeps one short line and never goes empty", () => {
    expect(pushPayload("done", { id: "s2", title: "", name: "fix-cart" }).title).toBe("fix-cart");
    expect(pushPayload("done", { id: "s2", title: "First\nsecond", name: "" }).title).toBe("First");
    expect(pushPayload("done", { id: "s2", title: "x".repeat(200), name: "" }).title).toHaveLength(
      80,
    );
    expect(pushPayload("done", { id: "s2", title: " ", name: "" }).title).toBe("Nex");
    expect(pushPayload("attention", session).body).toBe("Found something");
  });
});

describe("who needs a push", () => {
  it("finds the sessions that started needing you", () => {
    expect([...newlyNeedingYou(new Set(["a"]), new Set(["a", "b"]))]).toEqual(["b"]);
    expect(newlyNeedingYou(new Set(["a"]), new Set(["a"])).size).toBe(0);
  });

  it("finds automatic runs that just turned to attention", () => {
    const quiet = run({ runResult: null });
    expect(newAttentionRuns([quiet], [run()], new Set())).toEqual([run()]);
    expect(newAttentionRuns([], [run()], new Set())).toEqual([run()]);
    expect(newAttentionRuns([run()], [run()], new Set())).toEqual([]);
  });

  it("doesn't push again for a run reopened from the archive", () => {
    expect(newAttentionRuns([run({ archived: true })], [run()], new Set())).toEqual([]);
  });

  it("leaves out seen, quiet, manual, archived and hidden runs", () => {
    const none = new Set<string>();
    expect(newAttentionRuns([], [run({ runSeen: true })], none)).toEqual([]);
    expect(newAttentionRuns([], [run({ runResult: "quiet" })], none)).toEqual([]);
    expect(newAttentionRuns([], [run({ runTrigger: "manual" })], none)).toEqual([]);
    expect(newAttentionRuns([], [run({ archived: true })], none)).toEqual([]);
    expect(newAttentionRuns([], [run()], new Set(["p1"]))).toEqual([]);
  });

  it("hides the projects of hidden workspaces", () => {
    const hidden = hiddenProjectIds(
      [
        { id: "p1", workspaceId: "w1" },
        { id: "p2", workspaceId: "w2" },
      ],
      [
        { id: "w1", archived: true },
        { id: "w2", archived: false },
      ],
    );
    expect([...hidden]).toEqual(["p1"]);
  });

  it("pushes only to subscribed phones that aren't looking at Nex", () => {
    expect(shouldPush({ id: "d1", push }, { visibleDeviceIds: new Set() })).toBe(true);
    expect(shouldPush({ id: "d1", push }, { visibleDeviceIds: new Set(["d1"]) })).toBe(false);
    expect(shouldPush({ id: "d1" }, { visibleDeviceIds: new Set() })).toBe(false);
  });

  it("knows the push services", () => {
    expect(isPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isPushEndpoint("https://wns2-by3p.notify.windows.com/w/?token=abc")).toBe(true);
    expect(isPushEndpoint("https://apple.com.attacker.test/abc")).toBe(false);
    expect(isPushEndpoint("https://[::1]/abc")).toBe(false);
  });
});
