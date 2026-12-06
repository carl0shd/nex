export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export const RPC_ERROR = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
} as const;

export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

export interface McpToolOutcome {
  text: string;
  isError?: boolean;
  images?: { data: string; mimeType: string }[];
}

export interface McpHandlers {
  serverInfo: { name: string; version: string };
  instructions?: string;
  listTools: () => McpToolInfo[];
  callTool: (name: string, input: Record<string, unknown>) => Promise<McpToolOutcome>;
}

type RpcId = string | number | null;

export type RpcResponse =
  | { jsonrpc: "2.0"; id: RpcId; result: Record<string, unknown> }
  | { jsonrpc: "2.0"; id: RpcId; error: { code: number; message: string } };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const failure = (id: RpcId, code: number, message: string): RpcResponse => ({
  jsonrpc: "2.0",
  id,
  error: { code, message },
});

const success = (id: RpcId, result: Record<string, unknown>): RpcResponse => ({
  jsonrpc: "2.0",
  id,
  result,
});

export function negotiateVersion(requested: unknown): string {
  return typeof requested === "string" && PROTOCOL_VERSIONS.includes(requested)
    ? requested
    : PROTOCOL_VERSIONS[0];
}

const TYPE_NAMES: Record<string, string> = {
  string: "text",
  number: "a number",
  integer: "a whole number",
  boolean: "true or false",
};

function typeMatches(type: unknown, value: unknown): boolean {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "boolean":
      return typeof value === "boolean";
    default:
      return true;
  }
}

export function inputProblem(
  schema: McpToolInfo["inputSchema"],
  input: Record<string, unknown>,
): string | null {
  for (const key of schema.required ?? []) {
    if (input[key] === undefined || input[key] === null) return `Missing "${key}".`;
  }
  for (const [key, value] of Object.entries(input)) {
    const property = schema.properties[key];
    if (!isRecord(property) || value === undefined || value === null) continue;
    if (!typeMatches(property.type, value)) {
      return `"${key}" must be ${TYPE_NAMES[String(property.type)] ?? String(property.type)}.`;
    }
    if (Array.isArray(property.enum) && !property.enum.includes(value)) {
      return `"${key}" must be one of: ${property.enum.join(", ")}.`;
    }
  }
  return null;
}

const toolResult = (outcome: McpToolOutcome) => ({
  content: [
    { type: "text", text: outcome.text },
    ...(outcome.images ?? []).map((image) => ({ type: "image", ...image })),
  ],
  isError: outcome.isError === true,
});

async function callTool(id: RpcId, params: unknown, handlers: McpHandlers): Promise<RpcResponse> {
  const name = isRecord(params) ? params.name : undefined;
  if (typeof name !== "string") return failure(id, RPC_ERROR.invalidParams, "Missing tool name");
  const tool = handlers.listTools().find((item) => item.name === name);
  if (!tool) return failure(id, RPC_ERROR.invalidParams, `Unknown tool: ${name}`);
  const raw = isRecord(params) ? params.arguments : undefined;
  const input = isRecord(raw) ? raw : {};
  const problem = inputProblem(tool.inputSchema, input);
  if (problem) return success(id, toolResult({ text: problem, isError: true }));
  try {
    return success(id, toolResult(await handlers.callTool(name, input)));
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return success(id, toolResult({ text, isError: true }));
  }
}

export async function handleMessage(
  message: unknown,
  handlers: McpHandlers,
): Promise<RpcResponse | null> {
  if (!isRecord(message) || message.jsonrpc !== "2.0") {
    return failure(null, RPC_ERROR.invalidRequest, "Invalid request");
  }
  const { id, method, params } = message;
  if (id === undefined) return null;
  if (typeof id !== "string" && typeof id !== "number" && id !== null) {
    return failure(null, RPC_ERROR.invalidRequest, "Invalid id");
  }
  if (typeof method !== "string") return null;
  switch (method) {
    case "initialize":
      return success(id, {
        protocolVersion: negotiateVersion(isRecord(params) ? params.protocolVersion : undefined),
        capabilities: { tools: { listChanged: false } },
        serverInfo: handlers.serverInfo,
        ...(handlers.instructions && { instructions: handlers.instructions }),
      });
    case "ping":
      return success(id, {});
    case "tools/list":
      return success(id, { tools: handlers.listTools() });
    case "tools/call":
      return callTool(id, params, handlers);
    default:
      return failure(id, RPC_ERROR.methodNotFound, `Method not found: ${method}`);
  }
}

export async function handlePayload(
  payload: unknown,
  handlers: McpHandlers,
): Promise<RpcResponse | RpcResponse[] | null> {
  if (!Array.isArray(payload)) return handleMessage(payload, handlers);
  if (payload.length === 0) return failure(null, RPC_ERROR.invalidRequest, "Empty batch");
  const replies = await Promise.all(payload.map((message) => handleMessage(message, handlers)));
  const answered = replies.filter((reply): reply is RpcResponse => reply !== null);
  return answered.length > 0 ? answered : null;
}

export const parseError = (): RpcResponse => failure(null, RPC_ERROR.parse, "Parse error");
