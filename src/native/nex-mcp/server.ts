import { createServer, type IncomingMessage, type Server, type ServerResponse } from "http";
import type { AddressInfo } from "net";
import { handlePayload, parseError, type McpHandlers } from "@native/nex-mcp/protocol";

export const MCP_PATH = "/mcp";
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const BEARER = /^Bearer\s+(\S+)$/i;

export interface NexMcpServerDeps {
  sessionFor: (token: string) => string | null;
  handlersFor: (sessionId: string) => McpHandlers | null;
}

class BodyTooLarge extends Error {}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new BodyTooLarge());
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function reply(response: ServerResponse, status: number, body?: unknown, headers = {}) {
  if (body === undefined) {
    response.writeHead(status, headers).end();
    return;
  }
  response
    .writeHead(status, { ...headers, "Content-Type": "application/json" })
    .end(JSON.stringify(body));
}

function tokenOf(request: IncomingMessage): string | null {
  const header = request.headers.authorization;
  return (typeof header === "string" && BEARER.exec(header.trim())?.[1]) || null;
}

async function handle(request: IncomingMessage, response: ServerResponse, deps: NexMcpServerDeps) {
  const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
  if (path !== MCP_PATH) return reply(response, 404);
  // Browsers always send Origin and Claude Code never does, so a page can't reach the tools.
  if (request.headers.origin) return reply(response, 403);
  const token = tokenOf(request);
  const sessionId = token ? deps.sessionFor(token) : null;
  if (!sessionId) return reply(response, 401, undefined, { "WWW-Authenticate": "Bearer" });
  if (request.method !== "POST") return reply(response, 405, undefined, { Allow: "POST" });
  const handlers = deps.handlersFor(sessionId);
  if (!handlers) return reply(response, 401, undefined, { "WWW-Authenticate": "Bearer" });

  let payload: unknown;
  try {
    payload = JSON.parse(await readBody(request));
  } catch (error) {
    if (error instanceof BodyTooLarge) return reply(response, 413);
    return reply(response, 400, parseError());
  }
  const answer = await handlePayload(payload, handlers);
  if (answer === null) return reply(response, 202);
  return reply(response, 200, answer);
}

export function createNexMcpServer(deps: NexMcpServerDeps): Server {
  return createServer((request, response) => {
    handle(request, response, deps).catch((error: unknown) => {
      console.warn("The Nex MCP server failed a request:", error);
      if (!response.headersSent) reply(response, 500);
      else response.end();
    });
  });
}

export function listenOnLoopback(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve((server.address() as AddressInfo).port);
    });
  });
}
