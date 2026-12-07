import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { createServer, request, type Server } from "http";
import type { AddressInfo } from "net";
import { tmpdir } from "os";
import { join } from "path";
import {
  contentType,
  inlineFileType,
  isPublicPath,
  proxyToVite,
  requestPath,
  serveStatic,
} from "./static";

let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "nex-static-"));
  mkdirSync(join(root, "assets"));
  mkdirSync(join(root, "mobile-icons"));
  writeFileSync(join(root, "mobile.html"), "<p>phone</p>");
  writeFileSync(join(root, "index.html"), "<p>desktop</p>");
  writeFileSync(join(root, "sw.js"), "self;");
  writeFileSync(join(root, "assets", "mobile-abc.js"), "export {};");
  writeFileSync(join(root, "mobile-icons", "192.png"), "png");
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("phone static files", () => {
  it("decodes request paths and refuses traversal", () => {
    expect(requestPath("/")).toBe("/");
    expect(requestPath("/assets/app.js?v=1")).toBe("/assets/app.js");
    expect(requestPath("/../package.json")).toBeNull();
    expect(requestPath("/assets/%2e%2e/%2e%2e/package.json")).toBeNull();
    expect(requestPath("/assets/..%2fpackage.json")).toBeNull();
    expect(requestPath("/a/%5c..")).toBeNull();
    expect(requestPath("/%00")).toBeNull();
    expect(requestPath("//index.html")).toBeNull();
    expect(requestPath("/assets//app.js")).toBeNull();
    expect(requestPath("/%zz")).toBeNull();
    expect(requestPath("http://evil.com/")).toBeNull();
  });

  it("lists only the shell files as public", () => {
    expect(isPublicPath("/")).toBe(true);
    expect(isPublicPath("/assets/index-abc.js")).toBe(true);
    expect(isPublicPath("/mobile-icons/192.png")).toBe(true);
    expect(isPublicPath("/sw.js")).toBe(true);
    expect(isPublicPath("/index.html")).toBe(false);
    expect(isPublicPath("/api/me")).toBe(false);
    expect(isPublicPath("/nex-file/x")).toBe(false);
  });

  it("knows the content types it serves", () => {
    expect(contentType("/mobile.html")).toBe("text/html; charset=utf-8");
    expect(contentType("/assets/a.JS")).toBe("text/javascript; charset=utf-8");
    expect(contentType("/manifest.webmanifest")).toBe("application/manifest+json");
    expect(contentType("/x.bin")).toBe("application/octet-stream");
  });

  it("shows only images from the Nex folder inline", () => {
    expect(inlineFileType("/chats/a/shot.PNG")).toBe("image/png");
    expect(inlineFileType("/chats/a/chart.svg")).toBe("image/svg+xml");
    expect(inlineFileType("/chats/a/page.html")).toBeNull();
    expect(inlineFileType("/chats/a/run.js")).toBeNull();
    expect(inlineFileType("/chats/a/notes")).toBeNull();
  });

  it("serves the phone page at the root and never the desktop one", () => {
    expect(serveStatic(root, "/")?.body.toString()).toBe("<p>phone</p>");
    expect(serveStatic(root, "/")?.type).toBe("text/html; charset=utf-8");
    expect(serveStatic(root, "/mobile.html")?.immutable).toBe(false);
    expect(serveStatic(root, "/index.html")).toBeNull();
    expect(serveStatic(root, "/package.json")).toBeNull();
  });

  it("marks built assets immutable and keeps the worker fresh", () => {
    expect(serveStatic(root, "/assets/mobile-abc.js")?.immutable).toBe(true);
    expect(serveStatic(root, "/assets/mobile-abc.js")?.type).toBe("text/javascript; charset=utf-8");
    expect(serveStatic(root, "/sw.js")?.immutable).toBe(false);
    expect(serveStatic(root, "/mobile-icons/192.png")?.type).toBe("image/png");
    expect(serveStatic(root, "/assets/missing.js")).toBeNull();
    expect(serveStatic(root, "/assets")).toBeNull();
  });

  it("refuses traversal out of the renderer folder", () => {
    expect(serveStatic(root, "/assets/../index.html")).toBeNull();
    expect(serveStatic(root, "/assets/../../etc/passwd")).toBeNull();
  });
});

describe("phone dev proxy", () => {
  let upstream: Server;
  let proxy: Server;
  const seen: { url?: string; host?: string; cookie?: string }[] = [];

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      seen.push({ url: req.url, host: req.headers.host, cookie: req.headers.cookie });
      res.writeHead(200, {
        "Content-Type": "text/html",
        "Content-Security-Policy": "default-src *",
        "Set-Cookie": "vite=1",
      });
      res.end("from vite");
    });
    await new Promise<void>((resolve) => upstream.listen(0, "localhost", resolve));
    const target = `http://localhost:${(upstream.address() as AddressInfo).port}`;
    proxy = createServer((req, res) => proxyToVite(req, res, target));
    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  });

  afterAll(async () => {
    await new Promise((resolve) => proxy.close(resolve));
    await new Promise((resolve) => upstream.close(resolve));
  });

  const get = (path: string) =>
    new Promise<{ status: number; body: string; headers: Record<string, unknown> }>(
      (resolve, reject) => {
        const req = request(
          {
            host: "127.0.0.1",
            port: (proxy.address() as AddressInfo).port,
            path,
            headers: { Host: "carlos-mbp.tail3f9a.ts.net", Cookie: "nex-device=secret" },
          },
          (res) => {
            let body = "";
            res.on("data", (chunk) => (body += chunk));
            res.on("end", () =>
              resolve({ status: res.statusCode ?? 0, body, headers: res.headers }),
            );
          },
        );
        req.on("error", reject);
        req.end();
      },
    );

  it("maps the root to the phone page and rewrites the Host for Vite", async () => {
    const answer = await get("/");
    expect(answer.body).toBe("from vite");
    const port = (upstream.address() as AddressInfo).port;
    expect(seen.at(-1)).toEqual({
      url: "/mobile.html",
      host: `localhost:${port}`,
      cookie: undefined,
    });
  });

  it("keeps the query and drops Vite's own policy and cookies", async () => {
    const answer = await get("/mobile/main.tsx?t=1");
    expect(seen.at(-1)?.url).toBe("/mobile/main.tsx?t=1");
    expect(answer.headers["content-security-policy"]).toBeUndefined();
    expect(answer.headers["set-cookie"]).toBeUndefined();
  });
});
