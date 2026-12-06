import { describe, expect, it } from "vite-plus/test";
import {
  RPC_ERROR,
  handleMessage,
  handlePayload,
  inputProblem,
  negotiateVersion,
  type McpHandlers,
} from "@native/nex-mcp/protocol";

const handlers = (callTool?: McpHandlers["callTool"]): McpHandlers => ({
  serverInfo: { name: "nex", version: "1.0.0" },
  listTools: () => [
    {
      name: "show",
      description: "Show a panel",
      inputSchema: {
        type: "object",
        properties: { view: { type: "string", enum: ["changes", "notes"] } },
        required: ["view"],
      },
    },
  ],
  callTool: callTool ?? (async (name, input) => ({ text: `${name} ${String(input.view)}` })),
});

const request = (method: string, params?: unknown, id: number | string = 1) => ({
  jsonrpc: "2.0",
  id,
  method,
  params,
});

describe("nex mcp protocol", () => {
  it("echoes a known protocol version and falls back to the newest", () => {
    expect(negotiateVersion("2025-06-18")).toBe("2025-06-18");
    expect(negotiateVersion("2099-01-01")).toBe("2025-11-25");
    expect(negotiateVersion(undefined)).toBe("2025-11-25");
  });

  it("answers initialize with the tools capability and server info", async () => {
    const reply = await handleMessage(
      request("initialize", { protocolVersion: "2025-11-25", capabilities: {} }),
      handlers(),
    );
    expect(reply).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: {
        protocolVersion: "2025-11-25",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "nex", version: "1.0.0" },
      },
    });
  });

  it("gives notifications no reply", async () => {
    expect(
      await handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" }, handlers()),
    ).toBeNull();
  });

  it("answers ping and lists tools", async () => {
    expect(await handleMessage(request("ping"), handlers())).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: {},
    });
    const listed = await handleMessage(request("tools/list"), handlers());
    expect(listed && "result" in listed && listed.result.tools).toHaveLength(1);
  });

  it("refuses unknown methods, discovery included, so clients fall back", async () => {
    const reply = await handleMessage(request("server/discover"), handlers());
    expect(reply && "error" in reply && reply.error.code).toBe(RPC_ERROR.methodNotFound);
  });

  it("calls a tool and wraps its text", async () => {
    const reply = await handleMessage(
      request("tools/call", { name: "show", arguments: { view: "notes" } }),
      handlers(),
    );
    expect(reply).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: { content: [{ type: "text", text: "show notes" }], isError: false },
    });
  });

  it("reports an unknown tool as invalid params", async () => {
    const reply = await handleMessage(request("tools/call", { name: "nope" }), handlers());
    expect(reply && "error" in reply && reply.error.code).toBe(RPC_ERROR.invalidParams);
  });

  it("turns bad arguments and a throwing handler into tool errors", async () => {
    const missing = await handleMessage(
      request("tools/call", { name: "show", arguments: {} }),
      handlers(),
    );
    expect(missing && "result" in missing && missing.result).toEqual({
      content: [{ type: "text", text: 'Missing "view".' }],
      isError: true,
    });
    const throwing = await handleMessage(
      request("tools/call", { name: "show", arguments: { view: "notes" } }),
      handlers(async () => {
        throw new Error("No such task");
      }),
    );
    expect(throwing && "result" in throwing && throwing.result).toEqual({
      content: [{ type: "text", text: "No such task" }],
      isError: true,
    });
  });

  it("rejects messages that aren't JSON-RPC", async () => {
    const reply = await handleMessage({ id: 1, method: "ping" }, handlers());
    expect(reply && "error" in reply && reply.error.code).toBe(RPC_ERROR.invalidRequest);
  });

  it("answers a batch and drops its notifications", async () => {
    const replies = await handlePayload(
      [request("ping", undefined, 1), { jsonrpc: "2.0", method: "notifications/initialized" }],
      handlers(),
    );
    expect(replies).toEqual([{ jsonrpc: "2.0", id: 1, result: {} }]);
    expect(
      await handlePayload([{ jsonrpc: "2.0", method: "notifications/initialized" }], handlers()),
    ).toBeNull();
  });
});

describe("tool results", () => {
  it("sends screenshots as image content after the text", async () => {
    const reply = await handleMessage(
      request("tools/call", { name: "show", arguments: { view: "notes" } }),
      handlers(async () => ({ text: "Page", images: [{ data: "abc", mimeType: "image/jpeg" }] })),
    );
    expect(reply).toMatchObject({
      result: {
        content: [
          { type: "text", text: "Page" },
          { type: "image", data: "abc", mimeType: "image/jpeg" },
        ],
        isError: false,
      },
    });
  });
});

describe("tool input checks", () => {
  const schema = {
    type: "object" as const,
    properties: {
      view: { type: "string", enum: ["changes", "notes"] },
      line: { type: "integer" },
      diff: { type: "boolean" },
    },
    required: ["view"],
  };

  it("accepts good input and ignores unknown keys", () => {
    expect(inputProblem(schema, { view: "notes", line: 3, diff: true, other: 1 })).toBeNull();
  });

  it("names the first problem", () => {
    expect(inputProblem(schema, {})).toBe('Missing "view".');
    expect(inputProblem(schema, { view: "shell" })).toBe('"view" must be one of: changes, notes.');
    expect(inputProblem(schema, { view: "notes", line: 2.5 })).toBe(
      '"line" must be a whole number.',
    );
    expect(inputProblem(schema, { view: "notes", diff: "yes" })).toBe(
      '"diff" must be true or false.',
    );
  });
});
