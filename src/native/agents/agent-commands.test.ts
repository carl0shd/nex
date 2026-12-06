import { describe, expect, it } from "vite-plus/test";
import { toAgentCommands } from "@native/agents/agent-commands";

describe("toAgentCommands", () => {
  it("keeps the memory plugin's own skill out of the list", () => {
    const commands = toAgentCommands(
      [
        { name: "compact", builtin: true },
        { name: "kioku:kioku", description: "Memory" },
        { name: "kioku" },
        { name: "review", description: "Review" },
      ],
      "/nowhere",
    );
    expect(commands.map((command) => command.name)).toEqual(["compact", "review"]);
  });
});
