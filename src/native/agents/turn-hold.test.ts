import { describe, expect, it } from "vite-plus/test";
import { heldTurnIsClean, prefixMessage } from "@native/agents/turn-hold";

describe("heldTurnIsClean", () => {
  it("is clean only without an error and without a stop", () => {
    expect(heldTurnIsClean({ type: "result", is_error: false }, false)).toBe(true);
    expect(heldTurnIsClean({ type: "result" }, false)).toBe(true);
    expect(heldTurnIsClean({ type: "result", is_error: true }, false)).toBe(false);
    expect(heldTurnIsClean({ type: "result", is_error: false }, true)).toBe(false);
  });
});

describe("prefixMessage", () => {
  it("puts the block and a blank line before a text message", () => {
    expect(prefixMessage("Hi", "[Nex]")).toBe("[Nex]\n\nHi");
  });

  it("prefixes the first text block and keeps the rest", () => {
    const image = { type: "image", source: { type: "base64", data: "x" } };
    expect(
      prefixMessage(
        [image, { type: "text", text: "Look" }, { type: "text", text: "More" }],
        "[Nex]",
      ),
    ).toEqual([image, { type: "text", text: "[Nex]\n\nLook" }, { type: "text", text: "More" }]);
  });

  it("adds a text block when there is none", () => {
    const image = { type: "image" };
    expect(prefixMessage([image], "[Nex]")).toEqual([{ type: "text", text: "[Nex]" }, image]);
  });
});
