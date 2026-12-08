import { describe, expect, it } from "vite-plus/test";
import { innermostSubmodule, prefixMovedPaths } from "@native/git/submodule-paths";

describe("prefixMovedPaths", () => {
  it("puts the submodule path in front of rename and copy lines, quoted ones too", () => {
    const patch = [
      "diff --git a/sub/old.txt b/sub/new.txt",
      "similarity index 100%",
      "rename from old.txt",
      "rename to new.txt",
      'diff --git "a/sub/q\\"x.txt" "b/sub/c.txt"',
      'copy from "q\\"x.txt"',
      "copy to c.txt",
      "@@ -1 +1 @@",
      "-rename from kept",
      "+rename to kept",
      "",
    ].join("\n");
    expect(prefixMovedPaths(patch, "sub/").split("\n")).toEqual([
      "diff --git a/sub/old.txt b/sub/new.txt",
      "similarity index 100%",
      "rename from sub/old.txt",
      "rename to sub/new.txt",
      'diff --git "a/sub/q\\"x.txt" "b/sub/c.txt"',
      'copy from "sub/q\\"x.txt"',
      "copy to sub/c.txt",
      "@@ -1 +1 @@",
      "-rename from kept",
      "+rename to kept",
      "",
    ]);
  });
});

describe("innermostSubmodule", () => {
  it("picks the deepest submodule holding the path, never a name that only starts the same", () => {
    expect(innermostSubmodule("libs/ui/src/a.ts", ["libs", "libs/ui", "app"])).toBe("libs/ui");
    expect(innermostSubmodule("oberon-docs/a.md", ["oberon"])).toBeNull();
    expect(innermostSubmodule("oberon", ["oberon"])).toBeNull();
  });
});
