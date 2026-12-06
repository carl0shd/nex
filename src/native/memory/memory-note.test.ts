import { describe, expect, it } from "vite-plus/test";
import { mergeSpawn } from "@native/agents/spawn-plan";
import { memoryLayout } from "@native/memory/layout";
import { memoryContribution, memoryNote } from "@native/memory/memory-note";

const layout = memoryLayout("/n");
const layers = { personal: "me/memory", workspace: "me/ws-acme-abcdef", project: "me/shop-123456" };

describe("memoryNote", () => {
  it("names each memory this conversation loads", () => {
    const note = memoryNote(layers, layout.launcher);
    expect(note).toContain("me/memory (personal)");
    expect(note).toContain("me/ws-acme-abcdef (team)");
    expect(note).toContain("me/shop-123456 (project)");
    expect(note).toContain("/n/kioku/bin/kioku");
  });

  it("leaves out the layers that are off", () => {
    const note = memoryNote({ personal: "me/memory", workspace: null, project: null }, "/k");
    expect(note).not.toContain("(team)");
    expect(note).not.toContain("(project)");
  });
});

describe("memoryContribution", () => {
  it("loads the plugin with Nex's memory folder and launcher", () => {
    const contribution = memoryContribution(layout, layers, true);
    expect(contribution.pluginDirs).toEqual(["/n/kioku/current/plugin"]);
    expect(contribution.env).toMatchObject({
      KIOKU_HOME: "/n/memory",
      KIOKU_BIN: "/n/kioku/bin/kioku",
      KIOKU_BIN_DIR: "/n/kioku/bin",
    });
    expect(contribution.pathDirs).toEqual(["/n/kioku/bin"]);
    expect(contribution.allow).toEqual(["Bash(kioku *)"]);
    expect(contribution.settings).toEqual({});
  });

  it("turns Claude's own memory off when asked", () => {
    expect(memoryContribution(layout, layers, false).settings).toEqual({
      autoMemoryEnabled: false,
    });
  });

  it("gives the same plan twice, so agents never restart for nothing", () => {
    const first = mergeSpawn([memoryContribution(layout, layers, true)]);
    const second = mergeSpawn([memoryContribution(layout, layers, true)]);
    expect(second.signature).toBe(first.signature);
  });

  it("changes the plan when a project's memory turns on", () => {
    const off = mergeSpawn([memoryContribution(layout, { ...layers, project: null }, true)]);
    const on = mergeSpawn([memoryContribution(layout, layers, true)]);
    expect(on.signature).not.toBe(off.signature);
  });
});
