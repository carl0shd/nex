import { describe, expect, it } from "vite-plus/test";
import { recentProjectId } from "@/lib/recent-project";

const session = (projectId: string, lastOpened: string) => ({ projectId, lastOpened });

describe("recentProjectId", () => {
  it("picks the project of the most recently opened session", () => {
    expect(
      recentProjectId(
        [session("a", "2026-01-01T10:00:00Z"), session("b", "2026-01-02T10:00:00Z")],
        ["a", "b"],
      ),
    ).toBe("b");
  });

  it("skips sessions whose project isn't offered", () => {
    expect(
      recentProjectId(
        [session("general", "2026-01-03T10:00:00Z"), session("a", "2026-01-01T10:00:00Z")],
        ["a", "b"],
      ),
    ).toBe("a");
  });

  it("falls back to the first project, then to none", () => {
    expect(recentProjectId([], ["a", "b"])).toBe("a");
    expect(recentProjectId([session("x", "2026-01-01T10:00:00Z")], [])).toBeNull();
  });
});
