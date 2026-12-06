import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import type { Server } from "http";
import type { McpHandlers } from "@native/nex-mcp/protocol";
import { createNexMcpServer, listenOnLoopback } from "@native/nex-mcp/server";

const handlers: McpHandlers = {
  serverInfo: { name: "nex", version: "1.0.0" },
  listTools: () => [
    {
      name: "echo",
      description: "Echo",
      inputSchema: { type: "object", properties: { text: { type: "string" } } },
    },
  ],
  callTool: async (_name, input) => ({ text: `nex echo: ${String(input.text)}` }),
};

let server: Server;
let url: string;

beforeAll(async () => {
  server = createNexMcpServer({
    sessionFor: (token) => (token === "good" ? "s1" : token === "gone" ? "s2" : null),
    handlersFor: (sessionId) => (sessionId === "s1" ? handlers : null),
  });
  url = `http://127.0.0.1:${await listenOnLoopback(server)}/mcp`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const post = (body: unknown, token = "good", headers: Record<string, string> = {}) =>
  fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("nex mcp server", () => {
  it("only serves its path", async () => {
    const response = await fetch(url.replace("/mcp", "/other"), { method: "POST" });
    expect(response.status).toBe(404);
  });

  it("needs a token for a live session", async () => {
    expect((await post({ jsonrpc: "2.0", id: 1, method: "ping" }, "bad")).status).toBe(401);
    expect((await post({ jsonrpc: "2.0", id: 1, method: "ping" }, "gone")).status).toBe(401);
  });

  it("refuses requests from a browser page", async () => {
    const response = await post({ jsonrpc: "2.0", id: 1, method: "ping" }, "good", {
      Origin: "https://example.com",
    });
    expect(response.status).toBe(403);
  });

  it("has no event stream", async () => {
    const response = await fetch(url, {
      headers: { Accept: "text/event-stream", Authorization: "Bearer good" },
    });
    expect(response.status).toBe(405);
  });

  it("runs the handshake Claude Code sends", async () => {
    const discover = await post({ jsonrpc: "2.0", id: 0, method: "server/discover" });
    expect((await discover.json()).error.code).toBe(-32601);

    const init = await post({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-11-25", capabilities: {} },
    });
    expect(init.headers.get("content-type")).toBe("application/json");
    expect((await init.json()).result.protocolVersion).toBe("2025-11-25");

    const initialized = await post({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(initialized.status).toBe(202);

    const listed = await post({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect((await listed.json()).result.tools[0].name).toBe("echo");

    const called = await post({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "echo", arguments: { text: "hello" } },
    });
    expect((await called.json()).result.content[0].text).toBe("nex echo: hello");
  });

  it("answers broken JSON with a parse error", async () => {
    const response = await post("{not json");
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(-32700);
  });
});
