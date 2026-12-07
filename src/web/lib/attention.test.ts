import { describe, expect, it } from "vite-plus/test";
import { attentionFor, isLive, sameIds } from "@/lib/attention";

describe("attentionFor", () => {
  it("is hidden whenever the window is hidden, even for the focused task", () => {
    expect(attentionFor({ windowVisible: false, focused: true, visible: true })).toBe("hidden");
  });

  it("puts the focused task above the visible cards", () => {
    expect(attentionFor({ windowVisible: true, focused: true, visible: false })).toBe("focused");
    expect(attentionFor({ windowVisible: true, focused: false, visible: true })).toBe("visible");
  });

  it("leaves everything else in the background", () => {
    expect(attentionFor({ windowVisible: true, focused: false, visible: false })).toBe(
      "background",
    );
  });
});

describe("isLive", () => {
  it("only counts what is on screen", () => {
    expect(isLive("focused")).toBe(true);
    expect(isLive("visible")).toBe(true);
    expect(isLive("background")).toBe(false);
    expect(isLive("hidden")).toBe(false);
  });
});

describe("sameIds", () => {
  it("ignores order and duplicates", () => {
    expect(sameIds(new Set(["a", "b"]), ["b", "a", "a"])).toBe(true);
  });

  it("notices an added or a missing id", () => {
    expect(sameIds(new Set(["a"]), ["a", "b"])).toBe(false);
    expect(sameIds(new Set(["a", "b"]), ["a"])).toBe(false);
    expect(sameIds(new Set(["a"]), ["b"])).toBe(false);
  });
});
