import { describe, expect, it } from "vite-plus/test";
import { NO_ATTRIBUTION_RULE } from "@native/agents/attribution";
import {
  allowedByPlan,
  collectSpawn,
  mergeSpawn,
  registerSpawnSource,
  spawnArgs,
  spawnEnv,
  type SpawnContext,
} from "@native/agents/spawn-plan";
import type { Project, Session } from "@native/db/types";

const project = { id: "p1", name: "nex", path: "/code/nex", kind: "code" } as Project;
const context: SpawnContext = {
  session: { id: "s1", kind: "worktree", worktreePath: "/code/nex/.worktrees/a" } as Session,
  project,
  codeProject: project,
  workspaceId: "w1",
  account: null,
  agentSessionId: "c1",
};

describe("mergeSpawn", () => {
  it("starts the note with the attribution rule and joins the rest with blank lines", () => {
    const plan = mergeSpawn([
      { note: "First" },
      { note: null },
      { note: "  " },
      { note: "Second" },
    ]);
    expect(plan.note).toBe(`${NO_ATTRIBUTION_RULE}\n\nFirst\n\nSecond`);
  });

  it("lets later sources win per key and keeps lists unique", () => {
    const plan = mergeSpawn([
      { env: { A: "1", B: "1" }, allow: ["mcp__nex__*"], pathDirs: ["/a"] },
      { env: { B: "2", C: null }, allow: ["mcp__nex__*", "Bash(kioku *)"], pathDirs: ["/a", "/b"] },
    ]);
    expect(plan.env).toEqual({ A: "1", B: "2", C: null });
    expect(plan.allow).toEqual(["mcp__nex__*", "Bash(kioku *)"]);
    expect(plan.pathDirs).toEqual(["/a", "/b"]);
  });

  it("deep-merges settings and concatenates their lists", () => {
    const plan = mergeSpawn([
      { settings: { hooks: { Stop: [{ a: 1 }] }, x: 1 } },
      { settings: { hooks: { Stop: [{ b: 2 }] }, x: 2 } },
    ]);
    expect(plan.settings).toEqual({ hooks: { Stop: [{ a: 1 }, { b: 2 }] }, x: 2 });
  });

  it("keeps args in order, repeats included", () => {
    expect(mergeSpawn([{ args: ["--a", "x"] }, { args: ["--b", "x"] }]).args).toEqual([
      "--a",
      "x",
      "--b",
      "x",
    ]);
  });

  it("gives the same signature for the same contributions in any key order", () => {
    const one = mergeSpawn([{ env: { A: "1", B: "2" }, mcpServers: { nex: { url: "u", t: 1 } } }]);
    const two = mergeSpawn([{ mcpServers: { nex: { t: 1, url: "u" } }, env: { B: "2", A: "1" } }]);
    expect(one.signature).toBe(two.signature);
    expect(mergeSpawn([{ env: { A: "2" } }]).signature).not.toBe(one.signature);
  });
});

describe("collectSpawn", () => {
  it("calls sources in note order, whatever order they registered in", () => {
    const off = [
      registerSpawnSource("agent", () => ({ note: "agent" })),
      registerSpawnSource("environment", () => ({ note: "environment" })),
      registerSpawnSource("nex", () => ({ note: "nex" })),
    ];
    expect(collectSpawn(context).note).toBe(
      `${NO_ATTRIBUTION_RULE}\n\nnex\n\nenvironment\n\nagent`,
    );
    off.forEach((stop) => stop());
  });

  it("skips a source that throws", () => {
    const off = [
      registerSpawnSource("memory", () => {
        throw new Error("broken");
      }),
      registerSpawnSource("chat", () => ({ addDirs: ["/x"] })),
    ];
    expect(collectSpawn(context).addDirs).toEqual(["/x"]);
    off.forEach((stop) => stop());
  });

  it("is stable across calls for deterministic sources", () => {
    const off = registerSpawnSource("nex-tools", () => ({ mcpServers: { nex: { port: 1 } } }));
    expect(collectSpawn(context).signature).toBe(collectSpawn(context).signature);
    off();
  });
});

describe("spawnEnv", () => {
  it("applies the config dir, then the plan, deleting nulls and prefixing PATH", () => {
    const env = spawnEnv(
      { PATH: "/usr/bin", DOCKER_CONTEXT: "x", HOME: "/h" },
      { env: { DOCKER_CONTEXT: null, DOCKER_HOST: "unix:///s" }, pathDirs: ["/k/bin"] },
      { CLAUDE_CONFIG_DIR: "/c" },
    );
    expect(env).toEqual({
      PATH: "/k/bin:/usr/bin",
      HOME: "/h",
      DOCKER_HOST: "unix:///s",
      CLAUDE_CONFIG_DIR: "/c",
    });
  });
});

describe("spawnArgs", () => {
  it("lays out every part in order with one --mcp-config", () => {
    const plan = mergeSpawn([{ addDirs: ["/p"], pluginDirs: ["/plug"], args: ["--x"] }]);
    const args = spawnArgs(plan, {
      stream: ["--print"],
      flags: ["--model", "opus"],
      session: ["--resume", "c1"],
      mcpConfigs: ["/shared.json", "/run/mcp.json"],
      agent: ["--agent-arg"],
      extra: ["--extra"],
    });
    expect(args).toEqual([
      "--print",
      "--model",
      "opus",
      "--resume",
      "c1",
      "--append-system-prompt",
      NO_ATTRIBUTION_RULE,
      "--mcp-config",
      "/shared.json",
      "/run/mcp.json",
      "--add-dir",
      "/p",
      "--plugin-dir",
      "/plug",
      "--agent-arg",
      "--x",
      "--extra",
    ]);
  });

  it("leaves --mcp-config out without configs", () => {
    const args = spawnArgs(mergeSpawn([]), {
      stream: [],
      flags: [],
      session: [],
      mcpConfigs: [],
      agent: [],
      extra: [],
    });
    expect(args).not.toContain("--mcp-config");
  });
});

describe("allowedByPlan", () => {
  it("allows only tools of a server wildcard rule", () => {
    expect(allowedByPlan(["mcp__nex__*"], "mcp__nex__show")).toBe(true);
    expect(allowedByPlan(["mcp__nex__*"], "mcp__nexus__show")).toBe(false);
    expect(allowedByPlan(["Bash(kioku *)"], "Bash")).toBe(false);
    expect(
      allowedByPlan(["Bash(kioku *)"], "Bash", { command: 'kioku namespace add x --summary "y"' }),
    ).toBe(true);
    expect(
      allowedByPlan(["Bash(kioku *)"], "Bash", {
        command: "kioku page save --title \"a; b\" <<'EOF'\n## Rule\n\nrm -rf && done\nEOF",
      }),
    ).toBe(true);
    expect(
      allowedByPlan(["Bash(kioku *)"], "Bash", { command: "kioku page list && rm -rf x" }),
    ).toBe(false);
    expect(
      allowedByPlan(["Bash(kioku *)"], "Bash", {
        command: "kioku page save <<'EOF'\nx\nEOF\nrm -rf x",
      }),
    ).toBe(false);
    expect(allowedByPlan(["Bash(kioku *)"], "Bash", { command: "kiokux page list" })).toBe(false);
    expect(
      allowedByPlan(["Bash(kioku *)"], "Bash", {
        command: 'kioku page save --title "$(rm -rf x)"',
      }),
    ).toBe(false);
    expect(
      allowedByPlan(["Bash(kioku *)"], "Bash", {
        command: "kioku page save <<EOF\n$(rm -rf x)\nEOF",
      }),
    ).toBe(false);
    expect(
      allowedByPlan(["Bash(kioku *)"], "Bash", {
        command: "kioku page save <<'EOF'\nx\nEOF\nrm -rf x\nEOF",
      }),
    ).toBe(false);
    expect(allowedByPlan(["Bash(kioku *)"], "Read", { command: "kioku page list" })).toBe(false);
    expect(allowedByPlan(["mcp__nex__show"], "mcp__nex__show")).toBe(false);
  });
});
