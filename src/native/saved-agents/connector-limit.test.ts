import { describe, expect, it } from "vite-plus/test";
import { connectorDenyRules, serversToTurnOff } from "@native/saved-agents/connector-limit";

describe("serversToTurnOff", () => {
  const servers = [
    { name: "github", status: "connected" },
    { name: "Linear", status: "connected" },
    { name: "nex", status: "connected" },
    { name: "figma", status: "disabled" },
    { name: "claude.ai Gmail", status: "needs-auth" },
  ];

  it("turns off every connector the agent may not use", () => {
    expect(serversToTurnOff(servers, ["linear", "nex"])).toEqual(["github", "claude.ai Gmail"]);
  });

  it("leaves servers that are already off alone", () => {
    expect(serversToTurnOff(servers, ["github", "linear", "nex", "claude.ai gmail"])).toEqual([]);
  });
});

describe("connectorDenyRules", () => {
  it("denies each server's tools by the name Claude gives them", () => {
    expect(connectorDenyRules(["github", "claude.ai Gmail", "github"])).toEqual([
      "mcp__claude_ai_Gmail",
      "mcp__github",
    ]);
  });
});
