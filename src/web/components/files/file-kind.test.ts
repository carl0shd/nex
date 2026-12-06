import { describe, expect, it } from "vite-plus/test";
import {
  fileExtension,
  fileKind,
  fileName,
  filesLabel,
  joinPath,
  parentFolder,
  pickFile,
  relativeTo,
} from "@/components/files/file-kind";

describe("fileKind", () => {
  it("reads the kind from the extension", () => {
    expect(fileKind("notes/summary.md")).toBe("markdown");
    expect(fileKind("summary.XLSX")).toBe("sheet");
    expect(fileKind("chart.png")).toBe("image");
    expect(fileKind("scripts/fetch.py")).toBe("code");
    expect(fileKind("data.json")).toBe("data");
    expect(fileKind("deck.pdf")).toBe("pdf");
    expect(fileKind("archive.zip")).toBe("other");
  });

  it("treats files without an extension as text", () => {
    expect(fileKind("README")).toBe("text");
    expect(fileKind(".env")).toBe("text");
  });
});

describe("path helpers", () => {
  it("splits names and folders", () => {
    expect(fileExtension("a/b.tar.gz")).toBe("gz");
    expect(fileName("a/b/c.md")).toBe("c.md");
    expect(fileName("c.md")).toBe("c.md");
    expect(filesLabel(1)).toBe("1 file");
    expect(filesLabel(4)).toBe("4 files");
    expect(parentFolder("/x/chat/a/c.md")).toBe("/x/chat/a");
    expect(joinPath("/x/chat/", "/a/c.md")).toBe("/x/chat/a/c.md");
  });

  it("makes a path relative to the chat folder", () => {
    expect(relativeTo("/x/chat", "/x/chat/a/c.md")).toBe("a/c.md");
    expect(relativeTo("/x/chat/", "./c.md")).toBe("c.md");
    expect(relativeTo("/x/chat", "c.md")).toBe("c.md");
  });
});

describe("pickFile", () => {
  const paths = ["summary.md", "summary.xlsx"];

  it("prefers what Claude asked to show", () => {
    expect(pickFile(paths, "later.md", "summary.xlsx")).toBe("later.md");
  });

  it("keeps the user's pick while it exists, else the newest", () => {
    expect(pickFile(paths, null, "summary.xlsx")).toBe("summary.xlsx");
    expect(pickFile(paths, null, "gone.md")).toBe("summary.md");
    expect(pickFile([], null, null)).toBeNull();
  });
});
