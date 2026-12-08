import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_DOCK, dockFor, dockTab, dockTabsFor } from "@/lib/dock";

describe("dockTabsFor", () => {
  it("gives chats files instead of changes", () => {
    expect(dockTabsFor("chat")).toEqual(["files", "browser", "shell", "notes"]);
    expect(dockTabsFor("worktree")).toEqual(["changes", "browser", "shell", "notes"]);
  });

  it("leaves changes out of a task in a plain folder", () => {
    expect(dockTabsFor("folder")).toEqual(["browser", "shell", "notes"]);
    expect(dockTab("folder", "changes")).toBe("browser");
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

describe("a conversation that moved to a branch", () => {
  it("keeps files after changes while its folder has files", () => {
    expect(dockTabsFor("worktree", true)).toEqual([
      "changes",
      "files",
      "browser",
      "shell",
      "notes",
    ]);
    expect(dockTabsFor("chat", true)).toEqual(["files", "browser", "shell", "notes"]);
  });

  it("keeps a stored files tab once the conversation branches", () => {
    const stored = { open: true, tab: "files" as const, expanded: false };
    expect(dockFor("worktree", stored, true).tab).toBe("files");
    expect(dockFor("worktree", stored, false).tab).toBe("changes");
  });
});
