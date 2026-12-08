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
  it("names the branch Nex created, which may differ from the one Claude asked for", () => {
    expect(
      describeNexTool(
        call(
          "start_branch",
          { branch: "fix-tax" },
          { text: "Created feat/fix-tax-2 from main in /w/.worktrees/fix-tax-2. Nex moves…" },
        ),
        "",
      ),
    ).toMatchObject({ verb: "Started", target: "feat/fix-tax-2", aside: "from main" });
    expect(
      describeNexTool(call("start_branch", { branch: "fix-tax", base: "develop" }), ""),
    ).toMatchObject({ runningVerb: "Starting", target: "fix-tax", aside: "from develop" });
    expect(
      describeNexTool(
        call(
          "start_branch",
          { branch: "fix-tax" },
          {
            text: "The user declined the branch. Keep going without changing the project.",
            isError: true,
          },
        ),
        "",
      ),
    ).toMatchObject({ icon: "denied", verb: "Denied", meta: "by you" });
  });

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

  it("describes the shell, changes and notes tools", () => {
    expect(
      describeNexTool(call("shell_open", { name: "tests", command: "pnpm test" }), ""),
    ).toMatchObject({
      verb: "Opened",
      target: "tests",
      aside: "running pnpm test",
    });
    expect(
      describeNexTool(call("shell_send", { name: "Shell", text: "ls\nmore" }), ""),
    ).toMatchObject({ verb: "Typed", target: "ls", aside: "in Shell" });
    expect(describeNexTool(call("shell_send", { name: "Shell", key: "ctrl-c" }), "")).toMatchObject(
      { verb: "Pressed", target: "ctrl-c" },
    );
    expect(describeNexTool(call("shell_read", { name: "dev" }), "")).toMatchObject({
      verb: "Read the output of",
      target: "dev",
    });
    expect(
      describeNexTool(call("changes_diff", { path: "/repo/src/tax.ts" }), "/repo"),
    ).toMatchObject({ verb: "Read the diff of", target: "src/tax.ts" });
    expect(describeNexTool(call("changes", {}), "")).toMatchObject({
      verb: "Listed the changes",
      muted: true,
    });
    expect(
      describeNexTool(call("notes_edit", { old_text: "- [ ] tax", new_text: "- [x] tax" }), ""),
    ).toMatchObject({ verb: "Edited the notes", target: "- [x] tax" });
  });

  it("leaves other tools alone", () => {
    expect(describeNexTool(call("brand_new_tool", {}), "")).toBeNull();
    expect(nexToolOf("mcp__github__create_issue")).toBeNull();
  });
});

describe("nexPermissionPrompt", () => {
  it("asks before starting a branch, with Claude's reason", () => {
    expect(
      nexPermissionPrompt(
        "mcp__nex__start_branch",
        { branch: "feat/fix-tax", base: "main", reason: "The rounding lives in tax.ts" },
        "",
      ),
    ).toEqual({
      title: "Start feat/fix-tax from main",
      subject: "",
      body: ["The rounding lives in tax.ts"],
      alwaysLabel: "Always allow",
    });
    expect(
      nexPermissionPrompt(
        "mcp__nex__start_branch",
        { branch: "feat/fix-tax", base: "main", environment: true },
        "",
      ),
    ).toMatchObject({ subject: "", body: ["Its environment starts too."] });
  });

  it("words the handoff card", () => {
    expect(
      nexPermissionPrompt("mcp__nex__handoff", { title: "Fix tax", project: "shop" }, ""),
    ).toEqual({
      title: "Claude wants to hand this conversation off to a new task",
      subject: "Fix tax · shop",
      alwaysLabel: "Always allow",
    });
  });

  it("shows what Claude wants to run or type in a shell", () => {
    expect(
      nexPermissionPrompt("mcp__nex__shell_open", { name: "tests", command: "pnpm test" }, ""),
    ).toEqual({
      title: "Claude wants to run a command in a new shell",
      subject: "pnpm test",
      alwaysLabel: "Always allow shells here",
    });
    expect(
      nexPermissionPrompt("mcp__nex__shell_send", { name: "Shell", text: "git status" }, ""),
    ).toMatchObject({ title: "Claude wants to type in Shell", subject: "git status" });
    expect(
      nexPermissionPrompt("mcp__nex__shell_send", { name: "Shell", key: "ctrl-c" }, ""),
    ).toMatchObject({ title: "Claude wants to press ctrl-c in Shell" });
    expect(nexPermissionPrompt("mcp__nex__shell_close", { name: "Shell" }, "")).toMatchObject({
      title: "Claude wants to close Shell",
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
