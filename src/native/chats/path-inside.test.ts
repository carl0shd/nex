import { describe, expect, it } from "vite-plus/test";
import { isInside } from "@native/chats/path-inside";

describe("isInside", () => {
  it("accepts the folder and what is below it", () => {
    expect(isInside("/n/chats/a", "/n/chats/a")).toBe(true);
    expect(isInside("/n/chats/a", "/n/chats/a/notes/x.md")).toBe(true);
    expect(isInside("/n/chats/a/", "/n/chats/a/x.md")).toBe(true);
  });

  it("refuses a sibling that shares the prefix", () => {
    expect(isInside("/n/chats/a", "/n/chats/ab/x.md")).toBe(false);
    expect(isInside("/n/chats/a", "/n/chats")).toBe(false);
    expect(isInside("/n/chats/a", "/etc/passwd")).toBe(false);
  });
});
