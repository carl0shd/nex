import { describe, expect, it } from "vite-plus/test";
import { openTaskMessage, taskHash } from "./open-task";

describe("opening a task from a notification", () => {
  it("reads only the service worker's open-task message", () => {
    expect(openTaskMessage({ type: "open-task", sessionId: "a1-b2" })).toBe("a1-b2");
    expect(openTaskMessage({ type: "other", sessionId: "a1" })).toBeNull();
    expect(openTaskMessage({ type: "open-task", sessionId: "../settings" })).toBeNull();
    expect(openTaskMessage({ type: "open-task", sessionId: 3 })).toBeNull();
    expect(openTaskMessage("open-task")).toBeNull();
    expect(openTaskMessage(null)).toBeNull();
  });

  it("builds the task route", () => {
    expect(taskHash("a1-b2")).toBe("#/task/a1-b2");
  });
});
