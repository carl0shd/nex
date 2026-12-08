import { execFileSync } from "child_process";
import { describe, expect, it } from "vite-plus/test";
import { agentFlagSettings } from "@native/agents/attribution";
import { mainCheckoutFence } from "@native/agents/checkout-guard";
import { mergeSpawn } from "@native/agents/spawn-plan";
import { connectorDenyRules } from "@native/saved-agents/connector-limit";

type HookSettings = {
  hooks: { PreToolUse: { matcher: string; hooks: { command: string }[] }[] };
};

const commandOf = (settings: Record<string, unknown>) =>
  (settings as HookSettings).hooks.PreToolUse[0].hooks[0].command;

const runHook = (command: string, input: unknown) => {
  try {
    execFileSync("sh", ["-c", command], { input: JSON.stringify(input), stdio: "pipe" });
    return 0;
  } catch (error) {
    return (error as { status: number }).status;
  }
};

describe("mainCheckoutFence", () => {
  it("denies Edit, Write and NotebookEdit under the absolute path", () => {
    expect(mainCheckoutFence("/Users/me/code/shop/")).toEqual({
      permissions: {
        deny: [
          "Edit(//Users/me/code/shop/**)",
          "Write(//Users/me/code/shop/**)",
          "NotebookEdit(//Users/me/code/shop/**)",
        ],
      },
    });
  });

  it("falls back to a hook for paths a rule can't hold", () => {
    const fence = mainCheckoutFence("/Users/me/code/shop (old)");
    expect(fence.permissions).toBeUndefined();
    expect((fence as HookSettings).hooks.PreToolUse[0].matcher).toBe(
      "Edit|Write|MultiEdit|NotebookEdit",
    );
  });

  it("blocks only edits under the folder in the hook", () => {
    const folder = "/tmp/it's [weird] (old)*";
    const command = commandOf(mainCheckoutFence(folder));
    const edit = (path: string) => ({ tool_name: "Edit", tool_input: { file_path: path } });
    expect(runHook(command, edit(`${folder}/src/a.ts`))).toBe(2);
    expect(
      runHook(command, {
        tool_name: "NotebookEdit",
        tool_input: { notebook_path: `${folder}/n.ipynb` },
      }),
    ).toBe(2);
    expect(runHook(command, edit(`${folder}-copy/src/a.ts`))).toBe(0);
    expect(runHook(command, edit("/tmp/other/a.ts"))).toBe(0);
    expect(command).toContain("Call start_branch to change it.");
  });

  it("adds nothing for a path that isn't absolute", () => {
    expect(mainCheckoutFence("relative/path")).toEqual({});
  });

  it("keeps the fence next to the credit hook and the connector limits", () => {
    const plan = mergeSpawn([
      { settings: mainCheckoutFence("/code/shop") },
      { settings: { permissions: { deny: connectorDenyRules(["linear"]) } } },
    ]);
    const flags = agentFlagSettings({
      ultracode: false,
      allow: ["mcp__nex__*"],
      settings: plan.settings,
    });
    const permissions = flags.permissions as { deny: string[]; allow: string[] };
    expect(permissions.deny).toEqual([
      "Edit(//code/shop/**)",
      "Write(//code/shop/**)",
      "NotebookEdit(//code/shop/**)",
      ...connectorDenyRules(["linear"]),
    ]);
    expect(permissions.allow).toEqual(["mcp__nex__*"]);
    const hooks = (flags as HookSettings).hooks.PreToolUse.map((hook) => hook.matcher);
    expect(hooks).toEqual(["Bash"]);

    const odd = agentFlagSettings({
      ultracode: false,
      settings: mergeSpawn([{ settings: mainCheckoutFence("/code/shop (old)") }]).settings,
    });
    expect((odd as HookSettings).hooks.PreToolUse.map((hook) => hook.matcher)).toEqual([
      "Edit|Write|MultiEdit|NotebookEdit",
      "Bash",
    ]);
  });
});
