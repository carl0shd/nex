import { describe, expect, it } from "vite-plus/test";
import { cliFlags } from "@native/agents/agent-settings";

const flagSettings = (flags: string[]) =>
  JSON.parse(flags[flags.indexOf("--settings") + 1]) as Record<string, unknown>;

describe("cliFlags", () => {
  it("turns composer choices into Claude Code flags", () => {
    expect(cliFlags({ model: "sonnet-5", effort: "xhigh", mode: "edits" }).slice(0, 6)).toEqual([
      "--model",
      "sonnet",
      "--effort",
      "xhigh",
      "--permission-mode",
      "acceptEdits",
    ]);
  });

  it("leaves effort to Claude Code when none was chosen", () => {
    const flags = cliFlags({ model: "opus-5-5", effort: "", mode: "auto" });
    expect(flags).not.toContain("--effort");
  });

  it("never lets Claude credit itself in commits or pull requests", () => {
    const settings = flagSettings(cliFlags({ model: "opus-5-5", effort: "high", mode: "edits" }));
    expect(settings.attribution).toEqual({ commit: "", pr: "" });
    expect(settings.includeCoAuthoredBy).toBe(false);
    expect(JSON.stringify(settings.hooks)).toContain("PreToolUse");
  });

  it("runs ultracode at the highest effort with Claude Code's ultracode mode on", () => {
    const flags = cliFlags({ model: "opus-5-5", effort: "ultracode", mode: "bypass" });
    expect(flags).toContain("max");
    expect(flagSettings(flags).ultracode).toBe(true);
  });

  it("leaves ultracode off below it", () => {
    const flags = cliFlags({ model: "opus-5-5", effort: "max", mode: "bypass" });
    expect(flagSettings(flags).ultracode).toBeUndefined();
  });

  it("adds the plan's allow rules and settings without losing the credit hook", () => {
    const flags = cliFlags({ model: "opus-5-5", effort: "ultracode", mode: "auto" }, true, {
      allow: ["mcp__nex__*", "Bash(kioku *)"],
      settings: {
        autoMemoryEnabled: false,
        includeCoAuthoredBy: true,
        hooks: { PreToolUse: [{ matcher: "Read", hooks: [] }] },
      },
    });
    const settings = flagSettings(flags);
    expect(settings.permissions).toEqual({ allow: ["mcp__nex__*", "Bash(kioku *)"] });
    expect(settings.autoMemoryEnabled).toBe(false);
    expect(settings.includeCoAuthoredBy).toBe(false);
    expect(settings.ultracode).toBe(true);
    const hooks = (settings.hooks as { PreToolUse: { matcher: string }[] }).PreToolUse;
    expect(hooks.map((hook) => hook.matcher)).toEqual(["Read", "Bash"]);
  });

  it("sends no permissions without allow rules", () => {
    const flags = cliFlags({ model: "opus-5-5", effort: "high", mode: "auto" }, true, {
      allow: [],
      settings: {},
    });
    expect(flagSettings(flags).permissions).toBeUndefined();
  });
});
