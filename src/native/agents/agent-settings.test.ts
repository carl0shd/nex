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
});
