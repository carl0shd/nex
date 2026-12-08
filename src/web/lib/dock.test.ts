import { describe, expect, it } from "vite-plus/test";
import { DEFAULT_DOCK, dockFor, dockTab, dockTabsFor, type DockTab } from "@/lib/dock";

describe("dockTabsFor", () => {
  it("gives only tasks on a branch changes", () => {
    expect(dockTabsFor("worktree")).toEqual(["changes", "browser", "shell", "notes"]);
    expect(dockTabsFor("chat")).toEqual(["browser", "shell", "notes"]);
    expect(dockTabsFor("folder")).toEqual(["browser", "shell", "notes"]);
  });
});

describe("dockTab", () => {
  it("keeps a tab the session has", () => {
    expect(dockTab("chat", "notes")).toBe("notes");
    expect(dockTab("worktree", "changes")).toBe("changes");
  });

  it("falls back to the first tab for one the session lacks", () => {
    expect(dockTab("chat", "changes")).toBe("browser");
    expect(dockTab("folder", "changes")).toBe("browser");
  });

  it("falls back from a tab Nex no longer has", () => {
    const removed = "files" as DockTab;
    expect(dockTab("chat", removed)).toBe("browser");
    expect(dockTab("worktree", removed)).toBe("changes");
  });
});

describe("dockFor", () => {
  it("starts a chat on the browser", () => {
    expect(dockFor("chat", undefined)).toEqual({ ...DEFAULT_DOCK, tab: "browser" });
  });

  it("keeps the saved open and expanded state", () => {
    expect(dockFor("worktree", { open: false, tab: "browser", expanded: true })).toEqual({
      open: false,
      tab: "browser",
      expanded: true,
    });
  });
});
