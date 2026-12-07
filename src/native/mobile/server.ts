import {
  createServer,
  STATUS_CODES,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "http";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import type { AddressInfo } from "net";
import type { Duplex } from "stream";
import { isLoopback } from "@native/environments/proxy-routing";
import { portAnswers } from "@native/environments/port-probe";
import { clearDeviceCookie, deviceCookie, deviceCookieName, firstKnown } from "./auth";
import type { MobileDevice } from "./devices-model";
import { allowedHost, allowedOrigin, isHttps, sameSiteFetch } from "./hosts";
import {
  inlineFileType,
  isDesktopPage,
  isPublicPath,
  proxyToVite,
  requestPath,
  type StaticFile,
} from "./static";

export type PairError = "wrong" | "locked" | "closed";

export interface MobileServerDeps {
  origins(): readonly string[];
  hosts(): readonly string[];
  dnsName(): string | null;
  hostName(): string | null;
  pair(
    code: string,
    userAgent: string,
  ): { token: string; device: MobileDevice } | { error: PairError };
  deviceFor(token: string): MobileDevice | null;
  touch(id: string): void;
  forget(id: string): void;
  staticFile(path: string): StaticFile | null;
  devProxy?: { target: string };
  nexFile?(path: string): Promise<string | null>;
  previewOrigin?(host: string | undefined, tailnet: boolean): string | null;
  frameOrigins?(): readonly string[];
  onUpgrade?(request: IncomingMessage, socket: Duplex, head: Buffer, device: MobileDevice): void;
}

export const WS_PATH = "/ws";
const NEX_FILE_PREFIX = "/nex-file/";
const MAX_BODY_BYTES = 16 * 1024;
const LOOPBACKS = ["127.0.0.1", "::1"] as const;
const PAIR_STATUS: Record<PairError, number> = { wrong: 401, locked: 429, closed: 403 };

const socketOrigins = (origins: readonly string[]) =>
  origins.map((origin) => origin.replace(/^http/, "ws")).join(" ");

// Vite's dev page needs its inline React Refresh preamble and its own HMR socket.
// Older WebKit doesn't match a same-host WebSocket with 'self', so the socket is named.
const contentPolicy = (dev: boolean, origins: readonly string[], frames: readonly string[]) =>
  [
    "default-src 'self'",
    dev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    dev ? "connect-src 'self' ws: wss:" : `connect-src 'self' ${socketOrigins(origins)}`,
    `frame-src ${frames.length > 0 ? frames.join(" ") : "'none'"}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

// Files in the Nex folder are written by Claude, so none of them may run script on the app's origin.
const NEX_FILE_POLICY = "sandbox; default-src 'none'; style-src 'unsafe-inline'";

const securityHeaders = (
  dev: boolean,
  origins: readonly string[],
  frames: readonly string[],
): Record<string, string> => ({
  "Content-Security-Policy": contentPolicy(dev, origins, frames),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
});

export const acceptSocket = (address: string | undefined) => isLoopback(address);

class BodyTooLarge extends Error {}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new BodyTooLarge());
        request.resume();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function reply(
  response: ServerResponse,
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const base = { "Cache-Control": "no-store", ...headers };
  if (body === undefined) return void response.writeHead(status, base).end();
  response
    .writeHead(status, { ...base, "Content-Type": "application/json" })
    .end(JSON.stringify(body));
}

function serveFile(response: ServerResponse, file: StaticFile, head: boolean) {
  response.writeHead(200, {
    "Content-Type": file.type,
    "Content-Length": String(file.body.length),
    "Cache-Control": file.immutable ? "public, max-age=31536000, immutable" : "no-cache",
  });
  response.end(head ? undefined : file.body);
}

async function streamNexFile(response: ServerResponse, path: string, head: boolean) {
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) return reply(response, 404);
  const type = inlineFileType(path);
  response.writeHead(200, {
    "Content-Type": type ?? "application/octet-stream",
    "Content-Length": String(info.size),
    "Content-Security-Policy": NEX_FILE_POLICY,
    "Cache-Control": "private, no-cache",
    ...(type ? {} : { "Content-Disposition": "attachment" }),
  });
  if (head) return void response.end();
  const stream = createReadStream(path);
  stream.on("error", () => response.destroy());
  stream.pipe(response);
}

function deviceOf(request: IncomingMessage, deps: MobileServerDeps): MobileDevice | null {
  const device =
    firstKnown(request.headers.cookie, deviceCookieName(), deps.deviceFor)?.found ?? null;
  if (device) deps.touch(device.id);
  return device;
}

const deviceInfo = ({ id, name }: MobileDevice) => ({ id, name });

async function readCode(request: IncomingMessage): Promise<string | null> {
  const body: unknown = JSON.parse((await readBody(request)) || "null");
  const code = body && typeof body === "object" ? (body as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : null;
}

// `tailscale serve` may rewrite Host, so a cookie's Secure flag follows the checked Origin instead.
const httpsOrigin = (origin: string | undefined) =>
  origin?.toLowerCase().startsWith("https://") ?? false;

function sameSiteRequest(request: IncomingMessage): boolean {
  const fetchSite = request.headers["sec-fetch-site"];
  return sameSiteFetch(typeof fetchSite === "string" ? fetchSite : undefined);
}

async function handleApi(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  deps: MobileServerDeps,
) {
  const method = request.method ?? "GET";
  const secure = httpsOrigin(request.headers.origin);
  if (path === "/api/me" && method === "GET") {
    const tailnet = secure || isHttps(request.headers.host, deps.dnsName());
    const where = { host: deps.hostName(), tailnet };
    const device = deviceOf(request, deps);
    if (!device) return reply(response, 401, where);
    const previewOrigin = deps.previewOrigin?.(request.headers.host, tailnet) ?? null;
    return reply(response, 200, { device: deviceInfo(device), ...where, previewOrigin });
  }
  if (path === "/api/pair" && method === "POST") {
    let code: string | null;
    try {
      code = await readCode(request);
    } catch (error) {
      return reply(response, error instanceof BodyTooLarge ? 413 : 400);
    }
    if (code === null) return reply(response, 400);
    const result = deps.pair(code, request.headers["user-agent"] ?? "");
    if ("error" in result) return reply(response, PAIR_STATUS[result.error], result);
    return reply(
      response,
      200,
      { device: deviceInfo(result.device) },
      { "Set-Cookie": deviceCookie(result.token, { secure }) },
    );
  }
  const device = deviceOf(request, deps);
  if (!device) return reply(response, 401);
  if (path === "/api/logout" && method === "POST") {
    // Forgetting the last phone stops the server and drops its connections, so the reply goes out first.
    response.once("finish", () => deps.forget(device.id));
    return reply(response, 204, undefined, { "Set-Cookie": clearDeviceCookie({ secure }) });
  }
  return reply(response, 404);
}

async function handleNexFile(
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  deps: MobileServerDeps,
) {
  if (!deviceOf(request, deps)) return reply(response, 401);
  if (request.method === "POST" || !deps.nexFile) return reply(response, 404);
  const file = await deps.nexFile(path.slice(NEX_FILE_PREFIX.length - 1));
  if (!file) return reply(response, 404);
  await streamNexFile(response, file, request.method === "HEAD");
}

async function handle(request: IncomingMessage, response: ServerResponse, deps: MobileServerDeps) {
  for (const [name, value] of Object.entries(
    securityHeaders(Boolean(deps.devProxy), deps.origins(), deps.frameOrigins?.() ?? []),
  )) {
    response.setHeader(name, value);
  }
  if (!allowedHost(request.headers.host, deps.hosts())) return reply(response, 421);
  const method = request.method ?? "GET";
  if (!["GET", "HEAD", "POST"].includes(method)) return reply(response, 405);
  const { origin } = request.headers;
  const originRequired = method === "POST";
  if ((origin !== undefined || originRequired) && !allowedOrigin(origin, deps.origins())) {
    return reply(response, 403);
  }
  const path = requestPath(request.url);
  if (path === null) return reply(response, 404);
  if (path.startsWith("/api/")) {
    if (!sameSiteRequest(request)) return reply(response, 403);
    return handleApi(request, response, path, deps);
  }
  if (path.startsWith(NEX_FILE_PREFIX)) {
    if (!sameSiteRequest(request)) return reply(response, 403);
    return handleNexFile(request, response, path, deps);
  }
  if (method === "POST" || isDesktopPage(path)) {
    return reply(response, deviceOf(request, deps) ? 404 : 401);
  }
  if (deps.devProxy && path !== WS_PATH) {
    return proxyToVite(request, response, deps.devProxy.target);
  }
  if (isPublicPath(path)) {
    const file = deps.staticFile(path);
    return file ? serveFile(response, file, method === "HEAD") : reply(response, 404);
  }
  return reply(response, deviceOf(request, deps) ? 404 : 401);
}

function refuse(socket: Duplex, status: number) {
  socket.end(`HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nConnection: close\r\n\r\n`);
}

function handleUpgrade(
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  deps: MobileServerDeps,
) {
  socket.on("error", () => socket.destroy());
  if (!acceptSocket(request.socket.remoteAddress)) return void socket.destroy();
  if (!allowedHost(request.headers.host, deps.hosts())) return refuse(socket, 421);
  if (requestPath(request.url) !== WS_PATH) return refuse(socket, 404);
  if (!allowedOrigin(request.headers.origin, deps.origins())) return refuse(socket, 403);
  const fetchSite = request.headers["sec-fetch-site"];
  if (!sameSiteFetch(typeof fetchSite === "string" ? fetchSite : undefined)) {
    return refuse(socket, 403);
  }
  const device = deviceOf(request, deps);
  if (!device) return refuse(socket, 401);
  if (!deps.onUpgrade) return refuse(socket, 503);
  deps.onUpgrade(request, socket, head, device);
}

export function createMobileServer(deps: MobileServerDeps): Server {
  const server = createServer((request, response) => {
    handle(request, response, deps).catch((error: unknown) => {
      console.warn("The phone connection failed a request:", error);
      if (!response.headersSent) reply(response, 500);
      else response.end();
    });
  });
  server.on("connection", (socket) => {
    if (!acceptSocket(socket.remoteAddress)) socket.destroy();
  });
  server.on("upgrade", (request, socket, head) => handleUpgrade(request, socket, head, deps));
  return server;
}

function listenOn(server: Server, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const failed = () => resolve(false);
    server.once("error", failed);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", failed);
      resolve(true);
    });
  });
}

// Node sets SO_REUSEADDR, so a bind can succeed under another app's wildcard listener; ask first.
export async function listenLoopback(
  server: Server,
  ports: readonly number[],
  probe: (port: number) => number[] = (port) => [port],
): Promise<number> {
  for (const port of ports) {
    const probes = port === 0 ? [] : probe(port);
    const answered = await Promise.all(
      probes.flatMap((candidate) => LOOPBACKS.map((host) => portAnswers(candidate, host))),
    );
    if (answered.some(Boolean)) continue;
    if (await listenOn(server, port)) return (server.address() as AddressInfo).port;
  }
  throw new Error(`No free port for the phone connection (tried ${ports.join(", ")})`);
}
