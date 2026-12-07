import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "http";
import { connect } from "net";
import type { Duplex } from "stream";
import { proxyPageHtml, wantsHtml, type ProxyPage } from "@native/environments/proxy-page";
import { requestHead } from "@native/environments/proxy-routing";
import { firstKnown, previewCookie, previewCookieName } from "./auth";
import { allowedHost } from "./hosts";
import { GRANT_TTL_MS, type PreviewAccess, type PreviewGrant } from "./preview-access";
import {
  forwardHeaders,
  frameableHeaders,
  OPEN_PATH,
  parsePreviewPath,
  previewPrefix,
  previewTarget,
  type PreviewPath,
  type PreviewService,
} from "./preview-routing";
import { acceptSocket } from "./server";

export interface PreviewTask {
  slug: string;
  services: readonly PreviewService[];
}

export interface PreviewServer extends Server {
  closeDeviceSockets(deviceId?: string): void;
}

type DeviceSockets = Map<Duplex, string>;

export interface PreviewServerDeps {
  hosts(): readonly string[];
  previewOrigins(): readonly string[];
  appOrigins(): readonly string[];
  secure(host: string | undefined): boolean;
  access: PreviewAccess;
  deviceExists(id: string): boolean;
  task(sessionId: string): PreviewTask | null;
}

const CONNECT_MS = 5_000;
const ANSWER_MS = 30_000;

const PAGES = {
  signedOut: {
    tone: "quiet",
    title: "Open this from Nex",
    detail: "Open the task's Browser tab in Nex on your phone to see this page.",
    text: "Open the task's Browser tab in Nex on your phone to see this page.",
  },
  expired: {
    tone: "quiet",
    title: "This link expired",
    detail: "Open the Browser tab again to reload the page.",
    text: "This link expired. Open the Browser tab again.",
  },
  stopped: {
    tone: "quiet",
    title: "This task's environment isn't running",
    detail: "Start it from the task's actions to see its pages here.",
    text: "This task's environment isn't running.",
  },
  noService: {
    tone: "quiet",
    title: "Nothing to open here",
    detail: "This task has no service with that address.",
    text: "This task has no service with that address.",
  },
} satisfies Record<string, ProxyPage>;

function page(
  request: IncomingMessage,
  response: ServerResponse,
  status: number,
  shown: ProxyPage,
) {
  if (response.headersSent) return void response.destroy();
  const html = wantsHtml(request.headers.accept);
  response.writeHead(status, {
    "Content-Type": `${html ? "text/html" : "text/plain"}; charset=utf-8`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  response.end(html ? proxyPageHtml(shown) : `${shown.text}\n`);
}

const frameAncestors = (origins: readonly string[]) =>
  `frame-ancestors ${origins.length > 0 ? origins.join(" ") : "'none'"}`;

interface Resolved {
  grant: PreviewGrant;
  token: string;
  task: PreviewTask;
  service: PreviewService;
  path: string;
  prefixed: boolean;
}

type Resolution = Resolved | { status: number; page: ProxyPage };

function pickService(task: PreviewTask, key: string | null): PreviewService | undefined {
  if (key !== null) return task.services.find((service) => service.key === key);
  return task.services.find((service) => service.main) ?? task.services[0];
}

function resolve(request: IncomingMessage, deps: PreviewServerDeps): Resolution {
  const known = firstKnown(request.headers.cookie, previewCookieName(), deps.access.lookup);
  if (!known || !deps.deviceExists(known.found.deviceId)) {
    return { status: 401, page: PAGES.signedOut };
  }
  const { value: token, found: grant } = known;
  const choice = previewTarget(request.url, request.headers.referer, grant);
  if (choice.sessionId !== grant.sessionId) return { status: 403, page: PAGES.signedOut };
  const task = deps.task(grant.sessionId);
  if (!task || task.services.length === 0) return { status: 503, page: PAGES.stopped };
  const service = pickService(task, choice.service);
  if (!service) return { status: 404, page: PAGES.noService };
  return { grant, token, task, service, path: choice.path, prefixed: choice.prefixed };
}

function forwardContext(resolved: Resolved, deps: PreviewServerDeps, upgrade = false) {
  const { task, service } = resolved;
  const taskOrigin = (path: PreviewPath | null) => {
    const named =
      path && path.sessionId === resolved.grant.sessionId && pickService(task, path.service);
    return `http://${(named || service).host}`;
  };
  return { host: service.host, previewOrigins: deps.previewOrigins(), taskOrigin, upgrade };
}

function open(request: IncomingMessage, response: ServerResponse, deps: PreviewServerDeps) {
  const params = new URL(request.url ?? "/", "http://preview").searchParams;
  const ticket = params.get("ticket");
  const to = params.get("to") ?? "";
  const target = parsePreviewPath(to);
  const redeemed = ticket && target ? deps.access.redeem(ticket) : null;
  if (!redeemed || !target || redeemed.grant.sessionId !== target.sessionId) {
    return page(request, response, 403, PAGES.expired);
  }
  if (!deps.deviceExists(redeemed.grant.deviceId))
    return page(request, response, 401, PAGES.signedOut);
  deps.access.choose(redeemed.token, target.sessionId, target.service);
  const secure = deps.secure(request.headers.host);
  response.writeHead(302, {
    Location: `${previewPrefix(target.sessionId, target.service)}${target.rest || "/"}`,
    "Set-Cookie": previewCookie(redeemed.token, GRANT_TTL_MS / 1000, { secure }),
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  response.end();
}

function slashRedirect(request: IncomingMessage, response: ServerResponse): boolean {
  const own = parsePreviewPath(request.url);
  if (!own || own.rest.startsWith("/")) return false;
  response.writeHead(302, {
    Location: `${previewPrefix(own.sessionId, own.service)}/${own.rest}`,
    "Cache-Control": "no-store",
  });
  response.end();
  return true;
}

function forward(
  request: IncomingMessage,
  response: ServerResponse,
  resolved: Resolved,
  deps: PreviewServerDeps,
  sockets: DeviceSockets,
) {
  const socket = request.socket;
  sockets.set(socket, resolved.grant.deviceId);
  response.once("close", () => sockets.delete(socket));
  const https = deps.secure(request.headers.host);
  const location = {
    slug: resolved.task.slug,
    sessionId: resolved.grant.sessionId,
    service: resolved.service.key,
  };
  const upstream = httpRequest({
    host: "127.0.0.1",
    port: resolved.service.port,
    method: request.method,
    path: resolved.path,
    headers: forwardHeaders(request.headers, forwardContext(resolved, deps)),
  });
  upstream.setTimeout(ANSWER_MS, () => upstream.destroy());
  upstream.on("response", (answer) => {
    upstream.setTimeout(0);
    const headers = frameableHeaders(answer.headers, { https, location });
    const policy = headers["content-security-policy"];
    const own = frameAncestors(deps.appOrigins());
    headers["content-security-policy"] = policy ? `${String(policy)}, ${own}` : own;
    response.writeHead(answer.statusCode ?? 502, answer.statusMessage, headers);
    answer.pipe(response);
  });
  upstream.on("error", () => page(request, response, 502, PAGES.stopped));
  response.on("close", () => {
    if (!response.writableFinished) upstream.destroy();
  });
  request.pipe(upstream);
}

function handle(
  request: IncomingMessage,
  response: ServerResponse,
  deps: PreviewServerDeps,
  sockets: DeviceSockets,
) {
  if (!allowedHost(request.headers.host, deps.hosts())) {
    response.writeHead(421).end();
    return;
  }
  if ((request.url ?? "/").split("?")[0] === OPEN_PATH) {
    if (request.method !== "GET") return void response.writeHead(405).end();
    return open(request, response, deps);
  }
  const resolved = resolve(request, deps);
  if ("status" in resolved) return page(request, response, resolved.status, resolved.page);
  if (resolved.prefixed && slashRedirect(request, response)) return;
  if (resolved.prefixed) {
    deps.access.choose(resolved.token, resolved.grant.sessionId, resolved.service.key);
  }
  forward(request, response, resolved, deps, sockets);
}

function refuse(socket: Duplex, status: number) {
  socket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\n\r\n`);
}

function handleUpgrade(
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  deps: PreviewServerDeps,
  sockets: DeviceSockets,
) {
  socket.on("error", () => socket.destroy());
  if (!acceptSocket(request.socket.remoteAddress)) return void socket.destroy();
  if (!allowedHost(request.headers.host, deps.hosts())) return refuse(socket, 421);
  const resolved = resolve(request, deps);
  if ("status" in resolved) return refuse(socket, resolved.status);
  sockets.set(socket, resolved.grant.deviceId);
  socket.once("close", () => sockets.delete(socket));
  const upstream = connect(resolved.service.port, "127.0.0.1");
  upstream.setTimeout(CONNECT_MS, () => upstream.destroy());
  upstream.on("error", () => socket.destroy());
  socket.on("close", () => upstream.destroy());
  upstream.once("connect", () => {
    upstream.setTimeout(0);
    const headers = forwardHeaders(request.headers, forwardContext(resolved, deps, true));
    upstream.write(requestHead(request.method ?? "GET", resolved.path, headers));
    if (head.length > 0) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
}

export function createPreviewServer(deps: PreviewServerDeps): PreviewServer {
  const sockets: DeviceSockets = new Map();
  const server = createServer((request, response) => {
    try {
      handle(request, response, deps, sockets);
    } catch (error) {
      console.warn("The phone preview failed a request:", error);
      if (!response.headersSent) response.writeHead(500).end();
      else response.end();
    }
  });
  server.on("connection", (socket) => {
    if (!acceptSocket(socket.remoteAddress)) socket.destroy();
  });
  server.on("upgrade", (request, socket, head) =>
    handleUpgrade(request, socket, head, deps, sockets),
  );
  server.on("clientError", (_error, socket) => socket.destroy());
  // Upgraded sockets leave the server's books, so close() and closeAllConnections() never reach them.
  const closeDeviceSockets = (deviceId?: string) => {
    for (const [socket, owner] of sockets) {
      if (deviceId === undefined || owner === deviceId) socket.destroy();
    }
  };
  return Object.assign(server, { closeDeviceSockets });
}
