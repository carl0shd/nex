import { readFileSync, statSync } from "fs";
import { request, type IncomingMessage, type ServerResponse } from "http";
import { extname, join, posix } from "path";
import { isInside } from "./files";

export interface StaticFile {
  body: Buffer;
  type: string;
  immutable: boolean;
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".map": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

export const contentType = (path: string) =>
  TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";

const INLINE_FILE_TYPES = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".bmp",
  ".ico",
  ".svg",
]);

export const inlineFileType = (path: string) =>
  INLINE_FILE_TYPES.has(extname(path).toLowerCase()) ? contentType(path) : null;

const PUBLIC_FILES = new Set(["/", "/mobile.html", "/manifest.webmanifest", "/sw.js"]);
const PUBLIC_FOLDERS = ["/assets/", "/mobile-icons/"];

export const isPublicPath = (path: string) =>
  PUBLIC_FILES.has(path) || PUBLIC_FOLDERS.some((folder) => path.startsWith(folder));

export function requestPath(url: string | undefined): string | null {
  const raw = (url ?? "/").split(/[?#]/)[0];
  if (!raw.startsWith("/")) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (/[\\\0]/.test(decoded)) return null;
  const segments = decoded.split("/").slice(1);
  if (segments.some((segment) => segment === ".." || segment === ".")) return null;
  return posix.normalize(decoded) === decoded ? decoded : null;
}

const SHELL_PAGE = "/mobile.html";
const DESKTOP_PAGE = "/index.html";
const IMMUTABLE_FOLDER = "/assets/";

export const isDesktopPage = (path: string) => path === DESKTOP_PAGE;

export function shellPath(path: string): string {
  return path === "/" ? SHELL_PAGE : path;
}

export function serveStatic(root: string, path: string): StaticFile | null {
  if (!isPublicPath(path) || isDesktopPage(path) || posix.normalize(path) !== path) return null;
  const file = join(root, shellPath(path));
  if (!isInside(root, file)) return null;
  try {
    if (!statSync(file).isFile()) return null;
    return {
      body: readFileSync(file),
      type: contentType(file),
      immutable: path.startsWith(IMMUTABLE_FOLDER),
    };
  } catch {
    return null;
  }
}

const FORWARDED_HEADERS = [
  "accept",
  "accept-encoding",
  "accept-language",
  "if-none-match",
  "if-modified-since",
  "user-agent",
];
const DROPPED_RESPONSE_HEADERS = new Set([
  "content-security-policy",
  "access-control-allow-origin",
  "access-control-allow-credentials",
  "set-cookie",
]);

export function proxyToVite(
  incoming: IncomingMessage,
  response: ServerResponse,
  target: string,
): void {
  const upstream = new URL(target);
  const url = incoming.url ?? "/";
  const queryAt = url.indexOf("?");
  const path = queryAt < 0 ? url : url.slice(0, queryAt);
  const query = queryAt < 0 ? "" : url.slice(queryAt);
  const headers: Record<string, string> = { host: upstream.host };
  for (const name of FORWARDED_HEADERS) {
    const value = incoming.headers[name];
    if (typeof value === "string") headers[name] = value;
  }
  const forwarded = request(
    {
      hostname: upstream.hostname,
      port: upstream.port,
      method: incoming.method,
      path: `${shellPath(path)}${query}`,
      headers,
    },
    (answer) => {
      const kept = Object.fromEntries(
        Object.entries(answer.headers).filter(([name]) => !DROPPED_RESPONSE_HEADERS.has(name)),
      );
      response.writeHead(answer.statusCode ?? 502, kept);
      answer.pipe(response);
    },
  );
  forwarded.on("error", () => {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  });
  incoming.pipe(forwarded);
}
