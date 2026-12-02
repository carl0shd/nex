import { describe, expect, it } from "vite-plus/test";
import { splitUltracode, ultracodeRanges } from "@/lib/ultracode-word";

describe("ultracodeRanges", () => {
  it("finds every whole word, in any case", () => {
    expect(ultracodeRanges("ultracode this, then ULTRACODE that")).toEqual([
      { from: 0, to: 9 },
      { from: 21, to: 30 },
    ]);
  });

  it("ignores the word inside a longer one", () => {
    expect(ultracodeRanges("ultracoder myultracode ultracode_x")).toEqual([]);
  });

  it("matches next to punctuation", () => {
    expect(ultracodeRanges("(Ultracode).")).toEqual([{ from: 1, to: 10 }]);
  });

  it("returns nothing for plain text", () => {
    expect(ultracodeRanges("")).toEqual([]);
    expect(ultracodeRanges("fix the login")).toEqual([]);
  });
});

describe("splitUltracode", () => {
  it("splits around each match and keeps the original text", () => {
    const text = "please ultracode the refactor";
    const segments = splitUltracode(text);
    expect(segments).toEqual([
      { text: "please ", ultracode: false },
      { text: "ultracode", ultracode: true },
      { text: " the refactor", ultracode: false },
    ]);
    expect(segments.map((segment) => segment.text).join("")).toBe(text);
  });

  it("handles the word alone and back to back", () => {
    expect(splitUltracode("Ultracode")).toEqual([{ text: "Ultracode", ultracode: true }]);
    expect(splitUltracode("ultracode ultracode")).toEqual([
      { text: "ultracode", ultracode: true },
      { text: " ", ultracode: false },
      { text: "ultracode", ultracode: true },
    ]);
  });

  it("leaves text without the word as one segment", () => {
    expect(splitUltracode("fix the login")).toEqual([{ text: "fix the login", ultracode: false }]);
    expect(splitUltracode("")).toEqual([]);
  });
});
