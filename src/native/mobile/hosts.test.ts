import { describe, expect, it } from "vite-plus/test";
import {
  allowedHost,
  allowedOrigin,
  appHosts,
  appOrigins,
  isHttps,
  publicAddress,
  sameSiteFetch,
} from "./hosts";

const tailnet = { port: 1365, dnsName: "carlos-mbp.tail3f9a.ts.net", servePort: 443 };
const local = { port: 1385, dnsName: null, servePort: 10443 };

describe("phone hosts", () => {
  it("allows this Mac's loopback and its tailnet name", () => {
    const hosts = appHosts(tailnet);
    expect(allowedHost("127.0.0.1:1365", hosts)).toBe(true);
    expect(allowedHost("localhost:1365", hosts)).toBe(true);
    expect(allowedHost("carlos-mbp.tail3f9a.ts.net", hosts)).toBe(true);
    expect(allowedHost("Carlos-MBP.tail3f9a.ts.net:443", hosts)).toBe(true);
  });

  it("refuses other hosts and ports", () => {
    const hosts = appHosts(tailnet);
    expect(allowedHost("evil.com", hosts)).toBe(false);
    expect(allowedHost("127.0.0.1:1366", hosts)).toBe(false);
    expect(allowedHost("carlos-mbp.tail3f9a.ts.net.evil.com", hosts)).toBe(false);
    expect(allowedHost(undefined, hosts)).toBe(false);
    expect(allowedHost("carlos-mbp.tail3f9a.ts.net", appHosts(local))).toBe(false);
  });

  it("builds the app origins, with the serve port only when it isn't 443", () => {
    expect(appOrigins(tailnet)).toEqual([
      "http://127.0.0.1:1365",
      "http://localhost:1365",
      "https://carlos-mbp.tail3f9a.ts.net",
    ]);
    expect(appOrigins({ ...tailnet, servePort: 10443 })).toContain(
      "https://carlos-mbp.tail3f9a.ts.net:10443",
    );
    expect(appOrigins(local)).toEqual(["http://127.0.0.1:1385", "http://localhost:1385"]);
    expect(publicAddress("Carlos-MBP.tail3f9a.ts.net", 443)).toBe(
      "https://carlos-mbp.tail3f9a.ts.net",
    );
  });

  it("checks origins against the list", () => {
    const origins = appOrigins(tailnet);
    expect(allowedOrigin("https://carlos-mbp.tail3f9a.ts.net", origins)).toBe(true);
    expect(allowedOrigin("http://127.0.0.1:1365", origins)).toBe(true);
    expect(allowedOrigin("https://carlos-mbp.tail3f9a.ts.net:8443", origins)).toBe(false);
    expect(allowedOrigin("http://carlos-mbp.tail3f9a.ts.net", origins)).toBe(false);
    expect(allowedOrigin("https://evil.com", origins)).toBe(false);
    expect(allowedOrigin("null", origins)).toBe(false);
    expect(allowedOrigin(undefined, origins)).toBe(false);
  });

  it("marks only the tailnet name as https", () => {
    expect(isHttps("carlos-mbp.tail3f9a.ts.net", tailnet.dnsName)).toBe(true);
    expect(isHttps("carlos-mbp.tail3f9a.ts.net:10443", tailnet.dnsName)).toBe(true);
    expect(isHttps("127.0.0.1:1365", tailnet.dnsName)).toBe(false);
    expect(isHttps("carlos-mbp.tail3f9a.ts.net", null)).toBe(false);
  });

  it("lets only same-origin or typed requests through", () => {
    expect(sameSiteFetch(undefined)).toBe(true);
    expect(sameSiteFetch("same-origin")).toBe(true);
    expect(sameSiteFetch("none")).toBe(true);
    expect(sameSiteFetch("same-site")).toBe(false);
    expect(sameSiteFetch("cross-site")).toBe(false);
  });
});
