import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { request, type IncomingHttpHeaders, type Server } from "http";
import { connect } from "net";
import { tmpdir } from "os";
import { join } from "path";
import { newToken } from "./auth";
import { addDevice, findByToken, remove, type MobileDevice } from "./devices-model";
import { appHosts, appOrigins } from "./hosts";
import { acceptSocket, createMobileServer, listenLoopback, type MobileServerDeps } from "./server";
import { contentType, type StaticFile } from "./static";

const CODE = "482913";
let devices: MobileDevice[] = [];
let pairingState: "open" | "locked" | "closed" = "open";
let server: Server;
let port: number;
let files: string;

const shellPage = (path: string): StaticFile | null =>
  path === "/"
    ? { body: Buffer.from("<p>phone</p>"), type: contentType("/mobile.html"), immutable: false }
    : null;

const options = () => ({ port, dnsName: "carlos-mbp.tail3f9a.ts.net", servePort: 443 });

const deps: MobileServerDeps = {
  origins: () => appOrigins(options()),
  hosts: () => appHosts(options()),
  dnsName: () => options().dnsName,
  hostName: () => "carlos-mbp",
  pair: (code, userAgent) => {
    if (pairingState === "closed") return { error: "closed" };
    if (pairingState === "locked") return { error: "locked" };
    if (code.replace(/\D/g, "") !== CODE) return { error: "wrong" };
    const token = newToken();
    const added = addDevice(devices, userAgent || "Phone", token, Date.now());
    devices = added.list;
    return { token, device: added.device };
  },
  deviceFor: (token) => findByToken(devices, token),
  touch: () => {},
  forget: (id) => {
    devices = remove(devices, id);
  },
  staticFile: shellPage,
  nexFile: async (path) =>
    path.startsWith("/nex/") ? join(files, path.slice("/nex/".length)) : null,
};

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

function send(
  path: string,
  {
    method = "GET",
    headers = {},
    body,
  }: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port,
        path,
        method,
        headers: { Host: `127.0.0.1:${port}`, ...headers },
      },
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
    req.end(body);
  });
}

const origin = () => `http://127.0.0.1:${port}`;

const pair = (code: string, extra: Record<string, string> = {}) =>
  send("/api/pair", {
    method: "POST",
    headers: { Origin: origin(), "Content-Type": "application/json", ...extra },
    body: JSON.stringify({ code }),
  });

const cookieOf = (answer: Answer) => (answer.headers["set-cookie"]?.[0] ?? "").split(";")[0];

function upgrade(headers: Record<string, string>): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1", () => {
      const lines = [
        "GET /ws HTTP/1.1",
        `Host: 127.0.0.1:${port}`,
        "Connection: Upgrade",
        "Upgrade: websocket",
        "Sec-WebSocket-Version: 13",
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
        ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
      ];
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
    });
    let text = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => (text += chunk));
    socket.on("close", () => resolve(text.split("\r\n")[0]));
    socket.on("error", reject);
  });
}

beforeAll(async () => {
  files = mkdtempSync(join(tmpdir(), "nex-files-"));
  writeFileSync(join(files, "image.png"), "png bytes");
  writeFileSync(join(files, "page.html"), "<script src='run.js'></script>");
  writeFileSync(join(files, "run.js"), "alert(1)");
  mkdirSync(join(files, "folder"));
  server = createMobileServer(deps);
  port = await listenLoopback(server, [0]);
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(files, { recursive: true, force: true });
});

beforeEach(() => {
  devices = [];
  pairingState = "open";
});

describe("phone server", () => {
  it("pairs a phone and then knows it", async () => {
    const before = await send("/api/me");
    expect(before.status).toBe(401);
    expect(JSON.parse(before.body)).toEqual({ host: "carlos-mbp", tailnet: false });

    const paired = await pair("482 913");
    expect(paired.status).toBe(200);
    const setCookie = paired.headers["set-cookie"]?.[0] ?? "";
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).not.toContain("Secure");
    expect(paired.body).not.toContain(cookieOf(paired).split("=")[1]);

    const me = await send("/api/me", { headers: { Cookie: cookieOf(paired) } });
    expect(me.status).toBe(200);
    expect(JSON.parse(me.body).device.id).toBe(devices[0].id);
    expect(me.headers["cache-control"]).toBe("no-store");
  });

  it("sets a Secure cookie when the page came over https, whatever Host says", async () => {
    const paired = await pair(CODE, { Origin: "https://carlos-mbp.tail3f9a.ts.net" });
    expect(paired.status).toBe(200);
    expect(paired.headers["set-cookie"]?.[0]).toContain("Secure");
  });

  it("sets a Secure cookie when reached through the tailnet name", async () => {
    const paired = await pair(CODE, {
      Host: "carlos-mbp.tail3f9a.ts.net",
      Origin: "https://carlos-mbp.tail3f9a.ts.net",
    });
    expect(paired.status).toBe(200);
    expect(paired.headers["set-cookie"]?.[0]).toContain("Secure");
  });

  it("refuses a wrong code, a locked pairing and a closed one", async () => {
    expect((await pair("000000")).status).toBe(401);
    pairingState = "locked";
    expect((await pair(CODE)).status).toBe(429);
    pairingState = "closed";
    expect((await pair(CODE)).status).toBe(403);
    expect(devices).toHaveLength(0);
  });

  it("refuses a bad body", async () => {
    const answer = await send("/api/pair", {
      method: "POST",
      headers: { Origin: origin() },
      body: "{",
    });
    expect(answer.status).toBe(400);
    const large = await send("/api/pair", {
      method: "POST",
      headers: { Origin: origin() },
      body: JSON.stringify({ code: "1".repeat(20_000) }),
    });
    expect(large.status).toBe(413);
  });

  it("refuses an unknown Host", async () => {
    expect((await send("/", { headers: { Host: "evil.com" } })).status).toBe(421);
    expect((await send("/api/me", { headers: { Host: `localhost:${port + 1}` } })).status).toBe(
      421,
    );
  });

  it("refuses a POST without Origin or from another one", async () => {
    const body = JSON.stringify({ code: CODE });
    expect((await send("/api/pair", { method: "POST", body })).status).toBe(403);
    expect(
      (await send("/api/pair", { method: "POST", body, headers: { Origin: "https://evil.com" } }))
        .status,
    ).toBe(403);
    expect(
      (await send("/api/me", { headers: { Origin: "https://carlos-mbp.tail3f9a.ts.net:8443" } }))
        .status,
    ).toBe(403);
    expect(devices).toHaveLength(0);
  });

  it("refuses a page on the preview port, which is another origin", async () => {
    const preview = `http://127.0.0.1:${port + 1}`;
    expect((await pair(CODE, { Origin: preview })).status).toBe(403);
    expect((await send("/api/me", { headers: { Origin: preview } })).status).toBe(403);
    const paired = await pair(CODE);
    expect(await upgrade({ Cookie: cookieOf(paired), Origin: preview })).toContain("403");
  });

  it("refuses API calls from another site", async () => {
    const paired = await pair(CODE);
    const answer = await send("/api/me", {
      headers: { Cookie: cookieOf(paired), "Sec-Fetch-Site": "same-site" },
    });
    expect(answer.status).toBe(403);
    const otherPort = { Cookie: cookieOf(paired), Origin: "http://127.0.0.1:5173" };
    expect((await send("/api/me", { headers: otherPort })).status).toBe(403);
    expect(await upgrade(otherPort)).toContain("403");
  });

  it("still knows a phone when a page on this host plants a cookie of the same name", async () => {
    const paired = await pair(CODE);
    const planted = `nex-device=planted; ${cookieOf(paired)}`;
    expect((await send("/api/me", { headers: { Cookie: planted } })).status).toBe(200);
  });

  it("forgets a revoked phone", async () => {
    const paired = await pair(CODE);
    devices = [];
    expect((await send("/api/me", { headers: { Cookie: cookieOf(paired) } })).status).toBe(401);
  });

  it("logs a phone out", async () => {
    const paired = await pair(CODE);
    const out = await send("/api/logout", {
      method: "POST",
      headers: { Cookie: cookieOf(paired), Origin: origin() },
    });
    expect(out.status).toBe(204);
    expect(out.headers["set-cookie"]?.[0]).toContain("Max-Age=0");
    expect(devices).toHaveLength(0);
  });

  it("answers the logout of the last phone before its server drops connections", async () => {
    const forget = deps.forget;
    deps.forget = (id) => {
      forget(id);
      server.closeAllConnections();
    };
    try {
      const paired = await pair(CODE);
      const out = await send("/api/logout", {
        method: "POST",
        headers: { Cookie: cookieOf(paired), Origin: origin(), Connection: "close" },
      });
      expect(out.status).toBe(204);
      expect(devices).toHaveLength(0);
    } finally {
      deps.forget = forget;
    }
  });

  it("serves the shell without a cookie and nothing else", async () => {
    const page = await send("/");
    expect(page.status).toBe(200);
    expect(page.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(page.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(page.headers["x-content-type-options"]).toBe("nosniff");
    expect(page.headers["referrer-policy"]).toBe("no-referrer");
    expect((await send("/index.html")).status).toBe(401);
    expect((await send("/nex-file/Users/me/.ssh/id_rsa")).status).toBe(401);
  });

  it("serves a Nex file only to a paired phone on this site", async () => {
    const paired = await pair(CODE);
    const cookie = { Cookie: cookieOf(paired) };
    const image = await send("/nex-file/nex/image.png", { headers: cookie });
    expect(image.status).toBe(200);
    expect(image.body).toBe("png bytes");
    expect(image.headers["content-type"]).toBe("image/png");
    expect(image.headers["content-security-policy"]).toContain("sandbox");
    expect(image.headers["content-disposition"]).toBeUndefined();
    expect((await send("/nex-file/nex/image.png")).status).toBe(401);
    expect((await send("/nex-file/etc/passwd", { headers: cookie })).status).toBe(404);
    const crossSite = { ...cookie, "Sec-Fetch-Site": "cross-site" };
    expect((await send("/nex-file/nex/image.png", { headers: crossSite })).status).toBe(403);
  });

  it("never lets a Nex file run as a page or a script", async () => {
    const cookie = { Cookie: cookieOf(await pair(CODE)) };
    for (const name of ["page.html", "run.js"]) {
      const file = await send(`/nex-file/nex/${name}`, { headers: cookie });
      expect(file.status).toBe(200);
      expect(file.headers["content-type"]).toBe("application/octet-stream");
      expect(file.headers["content-disposition"]).toBe("attachment");
      expect(file.headers["content-security-policy"]).toContain("sandbox");
    }
    expect((await send("/nex-file/nex/folder", { headers: cookie })).status).toBe(404);
  });

  it("names the sockets it may connect to in the policy", async () => {
    const policy = (await send("/")).headers["content-security-policy"] ?? "";
    expect(policy).toContain(`ws://127.0.0.1:${port}`);
    expect(policy).toContain("wss://carlos-mbp.tail3f9a.ts.net");
  });

  it("refuses path traversal", async () => {
    expect((await send("//index.html")).status).toBe(404);
    expect((await send("/../package.json")).status).toBe(404);
    expect((await send("/assets/%2e%2e/%2e%2e/package.json")).status).toBe(404);
    expect((await send("/assets/..%2f..%2fpackage.json")).status).toBe(404);
  });

  it("refuses unknown methods", async () => {
    expect((await send("/", { method: "PUT", headers: { Origin: origin() } })).status).toBe(405);
  });

  it("refuses socket upgrades without a phone, an origin or a handler", async () => {
    expect(await upgrade({ Origin: origin() })).toContain("401");
    const paired = await pair(CODE);
    expect(await upgrade({ Cookie: cookieOf(paired) })).toContain("403");
    expect(await upgrade({ Cookie: cookieOf(paired), Origin: "https://evil.com" })).toContain(
      "403",
    );
    expect(await upgrade({ Cookie: cookieOf(paired), Origin: origin() })).toContain("503");
  });

  it("only accepts connections from this Mac", () => {
    expect(acceptSocket("127.0.0.1")).toBe(true);
    expect(acceptSocket("::1")).toBe(true);
    expect(acceptSocket("::ffff:127.0.0.1")).toBe(true);
    expect(acceptSocket("100.101.102.103")).toBe(false);
    expect(acceptSocket("192.168.1.20")).toBe(false);
    expect(acceptSocket(undefined)).toBe(false);
  });

  it("skips a port another app answers on", async () => {
    const other = createMobileServer(deps);
    const bound = await listenLoopback(other, [port, 0]);
    expect(bound).not.toBe(port);
    await new Promise<void>((resolve) => other.close(() => resolve()));
  });
});
