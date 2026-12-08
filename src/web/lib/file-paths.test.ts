import { describe, expect, it } from "vite-plus/test";
import { filesLabel, relativeTo } from "@/lib/file-paths";

describe("filesLabel", () => {
  it("counts files", () => {
    expect(filesLabel(1)).toBe("1 file");
    expect(filesLabel(4)).toBe("4 files");
  });
});

describe("relativeTo", () => {
  it("makes a path relative to the working folder", () => {
    expect(relativeTo("/w/task", "/w/task/a/c.md")).toBe("a/c.md");
    expect(relativeTo("/w/task/", "./c.md")).toBe("c.md");
    expect(relativeTo("/w/task", "c.md")).toBe("c.md");
  });
});
