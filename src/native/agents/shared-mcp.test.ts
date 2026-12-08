import { describe, expect, it } from "vite-plus/test";
import { missingServers, projectMcpServers } from "./shared-mcp";

describe("missingServers", () => {
  it("keeps the home servers the account doesn't define", () => {
    expect(
      missingServers(
        { github: { type: "http" }, notion: { type: "http" } },
        { notion: { type: "stdio" } },
      ),
    ).toEqual({ github: { type: "http" } });
  });

  it("returns null when the account already has them all", () => {
    expect(missingServers({ github: {} }, { github: {} })).toBeNull();
    expect(missingServers({}, {})).toBeNull();
  });
});

describe("projectMcpServers", () => {
  const mcpJson = { mcpServers: { db: { command: "db" }, docs: { type: "http" } } };

  it("passes the approved .mcp.json servers and the local ones", () => {
    const config = {
      projects: {
        "/code/shop": {
          enabledMcpjsonServers: ["db"],
          mcpServers: { local: { command: "x" } },
        },
        "/code/other": { enabledMcpjsonServers: ["docs"] },
      },
    };
    expect(projectMcpServers("/code/shop", mcpJson, [config])).toEqual({
      db: { command: "db" },
      local: { command: "x" },
    });
  });

  it("follows enable-all and leaves disabled servers out", () => {
    const config = {
      projects: {
        "/code/shop": { enableAllProjectMcpServers: true, disabledMcpjsonServers: ["docs"] },
      },
    };
    expect(projectMcpServers("/code/shop", mcpJson, [config])).toEqual({ db: { command: "db" } });
  });

  it("passes nothing the user never approved", () => {
    expect(projectMcpServers("/code/shop", mcpJson, [{}])).toEqual({});
    expect(projectMcpServers("/code/shop", {}, [{ projects: "bad" }])).toEqual({});
  });
});
