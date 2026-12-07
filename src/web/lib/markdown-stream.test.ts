import { describe, expect, it } from "vite-plus/test";
import { marked } from "marked";
import { settledLength } from "@/lib/markdown-stream";

const head = (text: string) => text.slice(0, settledLength(text));

describe("settledLength", () => {
  it("settles the blocks before the last blank line", () => {
    expect(head("One.\n\nTwo.\n\nThree is stre")).toBe("One.\n\nTwo.\n\n");
  });

  it("waits on a streaming line that could still become a list or a quote", () => {
    expect(head("One.\n\n1")).toBe("");
    expect(head("One.\n\n-")).toBe("");
    expect(head("One.\n\n")).toBe("");
    expect(head("One.\n\n12. a\nmore")).toBe("");
  });

  it("never settles inside an open code fence", () => {
    const text = "Intro.\n\n```ts\nconst a = 1;\n\nconst b = 2;\n";
    expect(head(text)).toBe("Intro.\n\n");
  });

  it("settles after a closed fence, with tildes and longer closers", () => {
    const text = "~~~~\na\n\nb\n~~~~~\n\nAfter.\nmore";
    expect(head(text)).toBe("~~~~\na\n\nb\n~~~~~\n\n");
    expect(head("```\na\n\n~~~\n\nb\n")).toBe("");
  });

  it("keeps loose lists, quotes and indented continuations together", () => {
    expect(head("- a\n\n- b\nmore")).toBe("");
    expect(head("1. a\n\n2. b\nmore")).toBe("");
    expect(head("> a\n\n> b\nmore")).toBe("");
    expect(head("- a\n\n  still a\nmore")).toBe("");
  });

  it("settles a list once a paragraph follows it", () => {
    expect(head("- a\n- b\n\nNext.\nmore")).toBe("- a\n- b\n\n");
  });
});

const FIXTURES = [
  "Intro paragraph.\n\nSecond one, with **bold**.\n\n- a\n- b\n\n- loose c\n\nAfter the list.\n",
  "1. one\n\n2. two\n   continued\n\n   indented part of two\n\n3. three\n\nDone.\n",
  "- item\n\n  ```ts\n  const a = 1;\n\n  const b = 2;\n  ```\n\n- next\n\nEnd.\n",
  "| a | b |\n| - | - |\n| 1 | 2 |\n\nText after table.\n\n> quote\n> more\n\n> second quote\n\nTail.\n",
  "Before.\n\n```\ncode\n\nmore code\n```\n\n~~~~\nx\n\n~~~\ny\n~~~~\n\nAfter.\n",
  "Start.\n\n<pre>\nraw\n\nstill raw\n</pre>\n\n<!-- a\n\nb -->\n\nEnd.\n",
];

const shape = (source: string) =>
  marked
    .lexer(source)
    .filter((token) => token.type !== "space")
    .map((token) => ({ type: token.type, raw: token.raw.trimEnd() }));

describe("settledLength as the renderer uses it", () => {
  it("lexes the settled head and the tail like the whole text", () => {
    for (const fixture of FIXTURES) {
      for (let length = 0; length <= fixture.length; length++) {
        const text = fixture.slice(0, length);
        const settled = settledLength(text);
        const split = [...shape(text.slice(0, settled)), ...shape(text.slice(settled))];
        expect(split, JSON.stringify(text)).toEqual(shape(text));
      }
    }
  });
});
