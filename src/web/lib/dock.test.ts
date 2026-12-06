import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_DOCK, dockFor, dockTab, dockTabsFor } from "@/lib/dock";

describe("dockTabsFor", () => {
  it("gives chats files instead of changes", () => {
    expect(dockTabsFor("chat")).toEqual(["files", "browser", "shell", "notes"]);
    expect(dockTabsFor("worktree")).toEqual(["changes", "browser", "shell", "notes"]);
    expect(dockTabsFor("folder")).toEqual(["changes", "browser", "shell", "notes"]);
  });
});

describe("dockTab", () => {
  it("keeps a tab the session has", () => {
    expect(dockTab("chat", "notes")).toBe("notes");
    expect(dockTab("worktree", "changes")).toBe("changes");
  });

  it("swaps changes and files for the kind that lacks one", () => {
    expect(dockTab("chat", "changes")).toBe("files");
    expect(dockTab("worktree", "files")).toBe("changes");
  });
});

describe("dockFor", () => {
  it("starts a chat on files", () => {
    expect(dockFor("chat", undefined)).toEqual({ ...DEFAULT_DOCK, tab: "files" });
  });

  it("keeps the saved open and expanded state", () => {
    expect(dockFor("worktree", { open: false, tab: "browser", expanded: true })).toEqual({
      open: false,
      tab: "browser",
      expanded: true,
    });
  });
});
