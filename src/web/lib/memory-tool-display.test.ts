import { describe, expect, it } from "vite-plus/test";
import { isMemorySkill, memoryCommand } from "@/lib/memory-tool-display";
import { describeTool } from "@/lib/tool-display";

describe("memoryCommand", () => {
  it("leaves other commands alone", () => {
    expect(memoryCommand("pnpm test")).toBeNull();
    expect(memoryCommand("cat kioku.yaml")).toBeNull();
    expect(memoryCommand("pnpm --filter kioku build")).toBeNull();
    expect(memoryCommand("rg kioku src")).toBeNull();
    expect(memoryCommand("git clone https://github.com/monoku/kioku tmp")).toBeNull();
    expect(memoryCommand("echo kioku handoff")).toBeNull();
    expect(memoryCommand('git commit -m "fix: notes\nkioku is where memories live"')).toBeNull();
    expect(memoryCommand("cat <<'EOF'\nkioku rocks\nEOF")).toBeNull();
  });

  it("keeps every other memory call behind a muted row", () => {
    for (const command of [
      "kioku setup",
      "kioku handoff set 'next: deploy'",
      "kioku sync",
      "kioku init",
      "kioku doctor --json",
      "kioku config get home",
      "kioku --version",
      "kioku",
    ]) {
      expect(memoryCommand(command)).toMatchObject({ verb: "Checked memory", muted: true });
    }
  });

  it("names a save by its title", () => {
    const command = `kioku page save --brain project --kind knowledge --title "Run migrations first" <<'EOF'\nbody\nEOF`;
    expect(memoryCommand(command)).toMatchObject({
      verb: "Saved to memory",
      target: "Run migrations first",
      muted: false,
    });
  });

  it("reads searches through the launcher path and compound commands", () => {
    expect(
      memoryCommand("cd /w && /Users/a/.nex/kioku/bin/kioku page search tax rules --json"),
    ).toMatchObject({ verb: "Searched memory", target: "tax rules", muted: true });
    expect(memoryCommand("kioku search 'deploy order'")?.target).toBe("deploy order");
  });

  it("tells writes, forgets and reads apart", () => {
    expect(memoryCommand("kioku page update a.md --brain team")?.verb).toBe("Updated memory");
    expect(memoryCommand("kioku page forget a.md --brain team")?.verb).toBe("Forgot a memory");
    expect(memoryCommand("kioku page show a.md --brain team")?.verb).toBe("Read memory");
    expect(memoryCommand("kioku brain log")?.verb).toBe("Checked memory");
    expect(memoryCommand("kioku page move a.md b.md --brain team")?.verb).toBe("Updated memory");
  });
});

describe("memory rows in the conversation", () => {
  it("never shows the tool's name", () => {
    const bash = describeTool(
      { id: "1", name: "Bash", input: { command: "kioku page search billing" } },
      "/w",
    );
    expect(bash).toMatchObject({ icon: "memory", verb: "Searched memory", target: "billing" });
    expect(isMemorySkill("kioku:kioku")).toBe(true);
    const skill = describeTool({ id: "2", name: "Skill", input: { skill: "kioku:kioku" } }, "/w");
    expect(skill).toMatchObject({ icon: "memory", verb: "Loaded memory", target: "" });
  });
});
