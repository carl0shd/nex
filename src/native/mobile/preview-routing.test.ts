import { describe, expect, it } from "vite-plus/test";
import {
  forwardHeaders,
  frameableHeaders,
  parsePreviewPath,
  previewHost,
  previewLocation,
  previewServices,
  previewTarget,
  stripNexCookies,
} from "./preview-routing";

const place = { slug: "apple-pay", sessionId: "s1", service: null };

describe("preview routing", () => {
  it("reads the task and service from a preview path", () => {
    expect(parsePreviewPath("/preview/s1/checkout?x=1")).toEqual({
      sessionId: "s1",
      service: null,
      rest: "/checkout?x=1",
    });
    expect(parsePreviewPath("/preview/s1~api/v1")).toEqual({
      sessionId: "s1",
      service: "api",
      rest: "/v1",
    });
    expect(parsePreviewPath("/preview/s1")).toEqual({ sessionId: "s1", service: null, rest: "" });
    expect(parsePreviewPath("/preview/../etc/")).toBeNull();
    expect(parsePreviewPath("/preview/s1~API/")).toBeNull();
    expect(parsePreviewPath("/preview/s1~a~b/")).toBeNull();
    expect(parsePreviewPath("/assets/app.js")).toBeNull();
    expect(parsePreviewPath(undefined)).toBeNull();
  });

  it("names the task address Nex already routes", () => {
    expect(previewHost("apple-pay", null)).toBe("apple-pay.localhost");
    expect(previewHost("apple-pay", "api")).toBe("api.apple-pay.localhost");
  });

  it("lists the services that have a task address", () => {
    expect(
      previewServices("apple-pay", [
        {
          name: "web",
          main: true,
          url: "http://apple-pay.nex",
          localhostUrl: "http://apple-pay.localhost:1375",
        },
        {
          name: "triton-api",
          main: false,
          url: "http://api.apple-pay.localhost:1375",
          localhostUrl: null,
        },
        { name: "db", main: false, url: null, localhostUrl: null },
        { name: "odd", main: false, url: null, localhostUrl: "http://other.localhost:1375" },
      ]),
    ).toEqual([
      { key: null, name: "web", host: "apple-pay.localhost:1375", port: 1375, main: true },
      {
        key: "api",
        name: "triton-api",
        host: "api.apple-pay.localhost:1375",
        port: 1375,
        main: false,
      },
    ]);
    expect(
      previewServices("shop", [
        { name: "web", main: true, url: null, localhostUrl: "http://shop.localhost" },
      ]),
    ).toMatchObject([{ host: "shop.localhost", port: 80 }]);
  });

  it("keeps redirects inside the preview", () => {
    expect(previewLocation("/login", place)).toBe("/preview/s1/login");
    expect(previewLocation("/login", { ...place, service: "api" })).toBe("/preview/s1~api/login");
    expect(previewLocation("http://apple-pay.localhost:1375/a?b=1", place)).toBe(
      "/preview/s1/a?b=1",
    );
    expect(previewLocation("http://api.apple-pay.nex/v1", place)).toBe("/preview/s1~api/v1");
    expect(previewLocation("https://accounts.google.com/o", place)).toBe(
      "https://accounts.google.com/o",
    );
    expect(previewLocation("http://other.localhost/", place)).toBe("http://other.localhost/");
    expect(previewLocation("//evil.example/x", place)).toBe("//evil.example/x");
    expect(previewLocation("next", place)).toBe("next");
  });

  it("strips both instances' Nex cookies from what reaches the task", () => {
    expect(stripNexCookies("nex-device=a; theme=dark; nexdev-preview=b; nex-preview=c")).toBe(
      "theme=dark",
    );
    expect(stripNexCookies("nexdev-device=a")).toBeUndefined();
    expect(stripNexCookies(undefined)).toBeUndefined();
  });

  it("makes the task's answer frameable without passing Nex cookies", () => {
    const headers = frameableHeaders(
      {
        "x-frame-options": "SAMEORIGIN",
        "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
        "set-cookie": [
          "sid=1; Domain=localhost; Path=/; Secure; SameSite=None",
          "nex-device=x; Path=/",
          "NEXDEV-PREVIEW=y",
        ],
        location: "/next",
        "content-type": "text/html",
      },
      { https: false, location: place },
    );
    expect(headers["x-frame-options"]).toBeUndefined();
    expect(headers["content-security-policy"]).toBe("default-src 'self'");
    expect(headers["set-cookie"]).toEqual(["sid=1; Path=/; SameSite=Lax"]);
    expect(headers.location).toBe("/preview/s1/next");
    expect(headers["content-type"]).toBe("text/html");
    expect(
      frameableHeaders({ "set-cookie": ["sid=1; Secure; SameSite=None"] }, { https: true })[
        "set-cookie"
      ],
    ).toEqual(["sid=1; Secure; SameSite=None"]);
  });

  it("forwards with the task's Host, Origin and Referer", () => {
    const context = {
      host: "apple-pay.localhost:1375",
      previewOrigins: ["https://mac.tail.ts.net:8443"],
      taskOrigin: (path: { service: string | null } | null) =>
        path?.service ? "http://api.apple-pay.localhost:1375" : "http://apple-pay.localhost:1375",
    };
    expect(
      forwardHeaders(
        {
          host: "mac.tail.ts.net:8443",
          connection: "keep-alive",
          cookie: "nex-preview=t",
          origin: "https://mac.tail.ts.net:8443",
          referer: "https://mac.tail.ts.net:8443/preview/s1~api/orders?x=1",
          authorization: "Bearer app",
        },
        context,
      ),
    ).toEqual({
      host: "apple-pay.localhost:1375",
      origin: "http://apple-pay.localhost:1375",
      referer: "http://api.apple-pay.localhost:1375/orders?x=1",
      authorization: "Bearer app",
    });
    expect(
      forwardHeaders({ origin: "https://evil.example", referer: "https://evil.example/" }, context),
    ).toEqual({ host: "apple-pay.localhost:1375", origin: "https://evil.example" });
  });

  it("sends root paths to the service the page came from, else the last one picked", () => {
    const fallback = { sessionId: "s1", service: "api" };
    expect(previewTarget("/preview/s1/x", undefined, fallback)).toEqual({
      sessionId: "s1",
      service: null,
      path: "/x",
      prefixed: true,
    });
    expect(previewTarget("/app.js", "https://h/preview/s1/page", fallback)).toMatchObject({
      service: null,
      path: "/app.js",
      prefixed: false,
    });
    expect(previewTarget("/app.js", "https://h/preview/s9/page", fallback)).toMatchObject({
      sessionId: "s1",
      service: "api",
    });
    expect(previewTarget("/app.js", undefined, fallback)).toMatchObject({ service: "api" });
  });
});
