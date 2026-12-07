import { describe, expect, it } from "vite-plus/test";
import {
  findNexTool,
  nexToolName,
  nexToolsFor,
  registerNexTools,
  type NexTool,
  type NexToolContext,
} from "@native/nex-mcp/registry";
import type { Project, Session } from "@native/db/types";
import { changeTools } from "@native/nex-mcp/tools/changes";

const context = (kind: Session["kind"]): NexToolContext => ({
  sessionId: "s1",
  session: { id: "s1", kind } as Session,
  project: { id: "p1", kind: "code" } as Project,
  codeProject: { id: "p1", kind: "code" } as Project,
  workspaceId: "w1",
});

const tool = (name: string, available?: NexTool["available"]): NexTool => ({
  name,
  description: name,
  inputSchema: { type: "object", properties: {} },
  available,
  handler: () => ({ text: name }),
});

describe("nex tool registry", () => {
  it("names tools the way Claude sees them", () => {
    expect(nexToolName("show")).toBe("mcp__nex__show");
  });

  it("filters tools by availability and replaces a group registered again", () => {
    registerNexTools("view", [tool("show")]);
    registerNexTools("env", [tool("env_status", (c) => c.session.kind !== "chat")]);
    expect(nexToolsFor(context("chat")).map((item) => item.name)).toEqual(["show"]);
    expect(nexToolsFor(context("worktree")).map((item) => item.name)).toEqual([
      "show",
      "env_status",
    ]);
    registerNexTools("view", [tool("open_file")]);
    expect(findNexTool("show", context("worktree"))).toBeNull();
    expect(findNexTool("env_status", context("chat"))).toBeNull();
    expect(findNexTool("open_file", context("chat"))?.name).toBe("open_file");
  });

  it("reads changes only in tasks", () => {
    registerNexTools("changes", changeTools);
    const names = (kind: Session["kind"]) => nexToolsFor(context(kind)).map((item) => item.name);
    expect(names("chat")).not.toContain("changes_diff");
    expect(names("worktree")).toEqual(expect.arrayContaining(["changes", "changes_diff"]));
  });
});
