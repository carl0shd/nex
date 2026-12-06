import { describe, expect, it } from "vite-plus/test";
import {
  WRITING_MS,
  fileUrl,
  hiddenPath,
  isImagePath,
  isInside,
  isWriting,
  looksBinary,
  skipEntry,
  sortFiles,
} from "@native/chats/chat-files-scan";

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

describe("skipEntry and hiddenPath", () => {
  it("skips dotfiles and dependency folders", () => {
    expect(skipEntry(".DS_Store", false)).toBe(true);
    expect(skipEntry(".git", true)).toBe(true);
    expect(skipEntry("node_modules", true)).toBe(true);
    expect(skipEntry("node_modules", false)).toBe(false);
    expect(skipEntry("summary.md", false)).toBe(false);
  });

  it("hides paths that go through a skipped entry", () => {
    expect(hiddenPath("node_modules/react/index.js")).toBe(true);
    expect(hiddenPath("out/.cache/a")).toBe(true);
    expect(hiddenPath("report/summary.md")).toBe(false);
  });
});

describe("isWriting", () => {
  it("is true only for a file changed in the last moments", () => {
    expect(isWriting(1000, 1000 + WRITING_MS - 1)).toBe(true);
    expect(isWriting(1000, 1000 + WRITING_MS)).toBe(false);
    expect(isWriting(5000, 1000)).toBe(false);
  });
});

describe("looksBinary", () => {
  it("finds null bytes", () => {
    expect(looksBinary(new Uint8Array([80, 75, 3, 4, 0, 0]))).toBe(true);
  });

  it("reads text as text", () => {
    expect(looksBinary(new TextEncoder().encode("# Summary\n\nÉxito: 14 invoices\n"))).toBe(false);
    expect(looksBinary(new Uint8Array())).toBe(false);
  });
});

describe("isImagePath", () => {
  it("knows common image types in any case", () => {
    expect(isImagePath("chart.PNG")).toBe(true);
    expect(isImagePath("logo.svg")).toBe(true);
    expect(isImagePath("summary.xlsx")).toBe(false);
  });
});

describe("fileUrl", () => {
  it("encodes each segment so the protocol can decode the path", () => {
    const url = fileUrl("/Users/ana/.nex/chats/w1/s1/Q4 #1?.png");
    expect(url).toBe("nex-file:///Users/ana/.nex/chats/w1/s1/Q4%20%231%3F.png");
    expect(decodeURIComponent(url.replace("nex-file://", ""))).toBe(
      "/Users/ana/.nex/chats/w1/s1/Q4 #1?.png",
    );
  });
});

describe("sortFiles", () => {
  it("puts the newest first, then by name", () => {
    const file = (path: string, modifiedAt: number) => ({
      path,
      size: 1,
      modifiedAt,
      writing: false,
    });
    expect(
      sortFiles([file("b.md", 1), file("c.md", 5), file("a.md", 1)]).map((item) => item.path),
    ).toEqual(["c.md", "a.md", "b.md"]);
  });
});
