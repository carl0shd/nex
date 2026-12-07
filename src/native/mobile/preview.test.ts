import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { createServer, request, type IncomingHttpHeaders, type Server } from "http";
import { connect, type AddressInfo } from "net";
import { appHosts, appOrigins } from "./hosts";
import { createPreviewServer, type PreviewServer, type PreviewServerDeps } from "./preview";
import { createPreviewAccess } from "./preview-access";
import { listenLoopback } from "./server";

interface Seen {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
}

let seen: Seen[] = [];
let task: Server;
let taskPort: number;
let preview: PreviewServer;
let port: number;
let running = true;
let tokens = 0;
let taskSocketClosed: Promise<void> | null = null;
const devices = new Set(["d1"]);

const access = createPreviewAccess(Date.now, () => `token-${++tokens}`);
const options = () => ({ port, dnsName: "carlos-mbp.tail3f9a.ts.net", servePort: 8443 });

const deps: PreviewServerDeps = {
  hosts: () => appHosts(options()),
  previewOrigins: () => appOrigins(options()),
  appOrigins: () => ["http://127.0.0.1:1385"],
  secure: () => false,
  access,
  deviceExists: (id) => devices.has(id),
  task: (sessionId) =>
    running && sessionId === "s1"
      ? {
          slug: "apple-pay",
          services: [
            {
              key: null,
              name: "web",
              host: `apple-pay.localhost:${taskPort}`,
              port: taskPort,
              main: true,
            },
            {
              key: "api",
              name: "api",
              host: `api.apple-pay.localhost:${taskPort}`,
              port: taskPort,
              main: false,
            },
          ],
        }
      : null,
};

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

function send(path: string, headers: Record<string, string> = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: "127.0.0.1", port, path, headers: { Host: `127.0.0.1:${port}`, ...headers } },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => (text += chunk));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }),
        );
      },
    );
    req.on("error", reject);
    req.end();
  });
}

async function openPreview(to = "/preview/s1/"): Promise<string> {
  const ticket = access.issue("d1", "s1");
  const answer = await send(`/__nex/open?ticket=${ticket}&to=${encodeURIComponent(to)}`);
  expect(answer.status).toBe(302);
  return (answer.headers["set-cookie"]?.[0] ?? "").split(";")[0];
}

beforeAll(async () => {
  task = createServer((req, res) => {
    seen.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers });
    if (req.url === "/go") {
      res.writeHead(302, { Location: `http://apple-pay.localhost:${taskPort}/checkout` }).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/plain",
      "X-Frame-Options": "DENY",
      "Set-Cookie": ["session=abc; Domain=localhost; Path=/; Secure", "nex-device=evil; Path=/"],
    });
    res.end(`task ${req.url}`);
  });
  task.on("upgrade", (_req, socket) => {
    taskSocketClosed = new Promise((resolve) => socket.once("close", () => resolve()));
    socket.on("end", () => socket.destroy());
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
    );
  });
  await new Promise<void>((resolve) => task.listen(0, "127.0.0.1", () => resolve()));
  taskPort = (task.address() as AddressInfo).port;
  preview = createPreviewServer(deps);
  port = await listenLoopback(preview, [0]);
});

afterAll(async () => {
  await new Promise<void>((resolve) => preview.close(() => resolve()));
  await new Promise<void>((resolve) => task.close(() => resolve()));
});

beforeEach(() => {
  seen = [];
  running = true;
  devices.add("d1");
});

describe("phone preview", () => {
  it("never answers as Nex: without a preview cookie every path is refused", async () => {
    for (const path of ["/", "/api/me", "/api/pair", "/ws", "/nex-file/x", "/preview/s1/"]) {
      expect((await send(path)).status).toBe(401);
    }
    expect(seen).toEqual([]);
  });

  it("refuses an unknown Host", async () => {
    expect((await send("/", { Host: "evil.example" })).status).toBe(421);
  });

  it("opens with a ticket once, then forwards to the task's address", async () => {
    const ticket = access.issue("d1", "s1");
    const opened = await send(`/__nex/open?ticket=${ticket}&to=%2Fpreview%2Fs1%2F`);
    expect(opened.status).toBe(302);
    expect(opened.headers.location).toBe("/preview/s1/");
    expect(opened.headers["set-cookie"]?.[0]).toMatch(/HttpOnly; SameSite=Lax/);
    expect((await send(`/__nex/open?ticket=${ticket}&to=%2Fpreview%2Fs1%2F`)).status).toBe(403);
    const cookie = (opened.headers["set-cookie"]?.[0] ?? "").split(";")[0];
    const page = await send("/preview/s1/checkout?step=2", {
      Cookie: `${cookie}; nex-device=secret; theme=dark`,
      Origin: `http://127.0.0.1:${port}`,
      Referer: `http://127.0.0.1:${port}/preview/s1~api/orders`,
    });
    expect(page.status).toBe(200);
    expect(page.body).toBe("task /checkout?step=2");
    expect(seen[0]?.headers.host).toBe(`apple-pay.localhost:${taskPort}`);
    expect(seen[0]?.headers.cookie).toBe("theme=dark");
    expect(seen[0]?.headers.origin).toBe(`http://apple-pay.localhost:${taskPort}`);
    expect(seen[0]?.headers.referer).toBe(`http://api.apple-pay.localhost:${taskPort}/orders`);
  });

  it("lets the page be framed by the app only and keeps Nex cookies out", async () => {
    const cookie = await openPreview();
    const page = await send("/preview/s1/", { Cookie: cookie });
    expect(page.headers["x-frame-options"]).toBeUndefined();
    expect(page.headers["content-security-policy"]).toBe("frame-ancestors http://127.0.0.1:1385");
    expect(page.headers["set-cookie"]).toEqual(["session=abc; Path=/"]);
  });

  it("routes root paths to the service picked last and rewrites redirects", async () => {
    const cookie = await openPreview("/preview/s1~api/");
    await send("/assets/app.js", { Cookie: cookie });
    expect(seen[0]?.headers.host).toBe(`api.apple-pay.localhost:${taskPort}`);
    const moved = await send("/preview/s1/go", { Cookie: cookie });
    expect(moved.headers.location).toBe("/preview/s1/checkout");
  });

  it("adds the slash a preview root needs", async () => {
    const cookie = await openPreview();
    const answer = await send("/preview/s1?x=1", { Cookie: cookie });
    expect(answer.status).toBe(302);
    expect(answer.headers.location).toBe("/preview/s1/?x=1");
  });

  it("finds its own cookie behind one a task page planted with the same name", async () => {
    const cookie = await openPreview();
    const answer = await send("/preview/s1/", { Cookie: `nex-preview=planted; ${cookie}` });
    expect(answer.status).toBe(200);
  });

  it("refuses another task, a stopped environment and a revoked phone", async () => {
    const cookie = await openPreview();
    expect((await send("/preview/s2/", { Cookie: cookie })).status).toBe(403);
    expect((await send("/preview/s1~nope/", { Cookie: cookie })).status).toBe(404);
    running = false;
    expect((await send("/preview/s1/", { Cookie: cookie })).status).toBe(503);
    running = true;
    devices.delete("d1");
    expect((await send("/preview/s1/", { Cookie: cookie })).status).toBe(401);
    expect(seen).toEqual([]);
  });

  it("closes a phone's open sockets when it is disconnected", async () => {
    const cookie = await openPreview();
    const socket = connect(port, "127.0.0.1");
    const upgraded = new Promise<string>((resolve) =>
      socket.once("data", (chunk: Buffer) => resolve(chunk.toString("utf8").split("\r\n")[0])),
    );
    const closed = new Promise<void>((resolve) => socket.once("close", () => resolve()));
    socket.write(
      [
        "GET /preview/s1/socket HTTP/1.1",
        `Host: 127.0.0.1:${port}`,
        `Cookie: ${cookie}`,
        "Connection: Upgrade",
        "Upgrade: websocket",
        "",
        "",
      ].join("\r\n"),
    );
    expect(await upgraded).toContain("101");
    preview.closeDeviceSockets("d2");
    preview.closeDeviceSockets("d1");
    await closed;
    await taskSocketClosed;
    expect(socket.destroyed || socket.readableEnded).toBe(true);
  });
});
