import { describe, expect, it } from "vite-plus/test";
import { describeTool } from "@/lib/tool-display";
import { describeNexTool, nexPermissionPrompt, nexToolOf } from "@/lib/nex-tool-display";
import type { ToolCall } from "@/lib/transcript";

const call = (
  tool: string,
  input: Record<string, unknown>,
  result?: { text: string; isError?: boolean },
): ToolCall => ({
  id: "t1",
  name: `mcp__nex__${tool}`,
  input,
  result: result && { text: result.text, isError: result.isError ?? false, data: null },
});

describe("describeNexTool", () => {
  it("reads like a sentence with the Nex logo", () => {
    const display = describeNexTool(
      call("open_file", { path: "/w/task/src/tax.ts", line: 12 }, { text: "Showed" }),
      "/w/task",
    );
    expect(display).toMatchObject({
      icon: "nex",
      verb: "Showed",
      runningVerb: "Showing",
      target: "src/tax.ts",
      aside: "in the panel",
      tag: "L12",
      prose: true,
    });
  });

  it("is what describeTool returns for a Nex tool", () => {
    expect(describeTool(call("notify", { message: "Build is green" }), "/w")).toMatchObject({
      icon: "nex",
      verb: "Notified you",
      target: "Build is green",
    });
  });

  it("names panels, renames and environment actions", () => {
    expect(describeNexTool(call("show", { view: "changes" }), "")).toMatchObject({
      verb: "Showed",
      target: "Changes",
    });
    expect(describeNexTool(call("set_title", { title: "Fix tax" }), "")).toMatchObject({
      verb: "Renamed to",
      target: "Fix tax",
    });
    expect(describeNexTool(call("env_control", { action: "pause" }), "")).toMatchObject({
      verb: "Paused the environment",
    });
    expect(
      describeNexTool(call("env_control", { action: "restart", service: "api" }), ""),
    ).toMatchObject({ verb: "Restarted", target: "api" });
    expect(describeNexTool(call("agent_run", { agent: "Facturación" }), "")).toMatchObject({
      verb: "Started",
      target: "Facturación",
    });
  });

  it("keeps quiet tools muted", () => {
    expect(describeNexTool(call("task_info", {}), "")?.muted).toBe(true);
    expect(describeNexTool(call("agent_status", { run: "r1" }), "")?.muted).toBe(true);
  });

  it("shows command output when there is some", () => {
    const display = describeNexTool(
      call("command_output", { name: "dev" }, { text: "dev (running):\nready on 5173" }),
      "",
    );
    expect(display?.detail).toEqual({
      kind: "output",
      lines: [{ text: "dev (running):" }, { text: "ready on 5173" }],
      hidden: 0,
    });
  });

  it("shows failures and denials", () => {
    expect(
      describeNexTool(
        call(
          "open_file",
          { path: "a.ts" },
          { text: "a.ts has no changes. In a task…", isError: true },
        ),
        "",
      ),
    ).toMatchObject({ tone: "red", verb: "Show", metaTone: "red" });
    expect(
      describeNexTool(
        call("handoff", { title: "Fix" }, { text: "The user denied the handoff.", isError: true }),
        "",
      ),
    ).toMatchObject({ icon: "denied", verb: "Denied", meta: "by you" });
  });

  it("shows the screenshot in its row", () => {
    const shot = call("browser_screenshot", {}, { text: "Home" });
    if (shot.result) shot.result.images = ["data:image/jpeg;base64,abc"];
    expect(describeNexTool(shot, "")).toMatchObject({
      detail: { kind: "image", src: "data:image/jpeg;base64,abc" },
      openByDefault: true,
    });
  });

  it("names what the browser tools acted on", () => {
    expect(
      describeNexTool(call("browser_click", { ref: 4 }, { text: 'Clicked "Create Deal".' }), ""),
    ).toMatchObject({ verb: "Clicked", target: "Create Deal" });
    expect(
      describeNexTool(
        call("browser_type", { ref: 2, text: "Acme" }, { text: 'Typed into "Deal Name".' }),
        "",
      ),
    ).toMatchObject({ verb: "Typed", target: "Acme", aside: "in Deal Name" });
    expect(
      describeNexTool(call("browser_eval", { script: "return 1", description: "the form" }), ""),
    ).toMatchObject({ verb: "Checked", target: "the form" });
    expect(
      describeNexTool(call("browser_read", {}, { text: "Deals — http://a.nex/\n3" }), ""),
    ).toMatchObject({ verb: "Read", target: "Deals" });
  });

  it("describes the browser tools", () => {
    expect(
      describeNexTool(call("browser_open", { url: "http://fix-tax.nex/login" }), ""),
    ).toMatchObject({
      verb: "Opened",
      target: "fix-tax.nex",
      aside: "in the browser",
    });
    expect(describeNexTool(call("browser_read", {}), "")).toMatchObject({ muted: true });
    expect(
      nexPermissionPrompt("mcp__nex__browser_open", { url: "https://example.com/a" }, ""),
    ).toMatchObject({
      title: "Claude wants to open",
      subject: "example.com",
    });
  });

  it("leaves other tools alone", () => {
    expect(describeNexTool(call("brand_new_tool", {}), "")).toBeNull();
    expect(nexToolOf("mcp__github__create_issue")).toBeNull();
  });
});

describe("nexPermissionPrompt", () => {
  it("words the handoff card", () => {
    expect(
      nexPermissionPrompt("mcp__nex__handoff", { title: "Fix tax", project: "shop" }, ""),
    ).toEqual({
      title: "Claude wants to hand this chat off to a new task",
      subject: "Fix tax · shop",
      alwaysLabel: "Always allow",
    });
  });

  it("words other Nex tools from their row", () => {
    expect(nexPermissionPrompt("mcp__nex__agent_run", { agent: "Reporter" }, "")).toMatchObject({
      title: "Claude wants to start",
      subject: "Reporter",
    });
    expect(nexPermissionPrompt("Bash", { command: "ls" }, "")).toBeNull();
  });
});
