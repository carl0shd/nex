import { describe, expect, it } from "vite-plus/test";
import { queuedCommandAsUser, steer, takeSteer, turnContinues } from "./steering";

const replay = (uuid: string, extra: Record<string, unknown> = {}) => ({
  type: "user",
  isReplay: true,
  parent_tool_use_id: null,
  uuid,
  message: { role: "user", content: "text" },
  ...extra,
});

describe("takeSteer", () => {
  it("takes the replay of a message sent while Claude worked, by the uuid Nex wrote", () => {
    const pending = [steer("first"), steer("second")];
    expect(takeSteer(pending, replay("second"))).toBe(true);
    expect(pending).toEqual([steer("first")]);
  });

  it("leaves replays of other messages and subagent lines alone", () => {
    const pending = [steer("steer")];
    expect(takeSteer(pending, replay("the turn's own message"))).toBe(false);
    expect(takeSteer(pending, replay("steer", { parent_tool_use_id: "toolu_1" }))).toBe(false);
    expect(takeSteer(pending, replay("steer", { isReplay: false }))).toBe(false);
    expect(pending).toEqual([steer("steer")]);
  });
});

describe("turnContinues", () => {
  it("keeps the turn going while a message waits for its replay", () => {
    const pending = [steer("late")];
    expect(turnContinues(pending)).toBe(true);
    expect(pending).toEqual([{ ...steer("late"), results: 1 }]);
  });

  it("gives up on a message that outlived a second result", () => {
    const pending = [steer("late")];
    turnContinues(pending);
    expect(turnContinues(pending)).toBe(false);
    expect(pending).toEqual([]);
  });

  it("ends the turn when nothing waits", () => {
    expect(turnContinues([])).toBe(false);
  });
});

describe("queuedCommandAsUser", () => {
  it("turns a message absorbed mid-turn into the user line its replay had", () => {
    expect(
      queuedCommandAsUser({
        type: "attachment",
        parentUuid: "p1",
        isSidechain: false,
        uuid: "a1",
        timestamp: "2026-12-13T04:06:03.200Z",
        attachment: {
          type: "queued_command",
          prompt: "also say banana",
          source_uuid: "u1",
          commandMode: "prompt",
          timestamp: "2026-12-13T04:06:03.125Z",
        },
      }),
    ).toEqual({
      type: "user",
      uuid: "u1",
      parentUuid: "p1",
      isSidechain: false,
      timestamp: "2026-12-13T04:06:03.125Z",
      message: { role: "user", content: "also say banana" },
    });
  });

  it("ignores other attachments", () => {
    expect(queuedCommandAsUser({ type: "attachment", attachment: { type: "todo" } })).toBeNull();
    expect(
      queuedCommandAsUser({
        type: "attachment",
        attachment: { type: "queued_command", commandMode: "task-notification", source_uuid: "x" },
      }),
    ).toBeNull();
  });
});
