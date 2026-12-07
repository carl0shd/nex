import { describe, expect, it } from "vite-plus/test";
import {
  parseStatus,
  serveArgs,
  serveDecision,
  serveEnableUrl,
  servedTarget,
} from "./tailscale-parse";

const RUNNING = JSON.stringify({
  Version: "1.78.1",
  BackendState: "Running",
  Self: { HostName: "Carlos's MacBook Pro", DNSName: "carlos-mbp.tail3f9a.ts.net." },
  MagicDNSSuffix: "tail3f9a.ts.net",
});

const target = "http://127.0.0.1:1365";
const host = "carlos-mbp.tail3f9a.ts.net";
const serving = (proxy: string) =>
  JSON.stringify({
    TCP: { "443": { HTTPS: true } },
    Web: { [`${host}:443`]: { Handlers: { "/": { Proxy: proxy } } } },
  });
const options = { host, httpsPort: 443, target, ownTargets: [target, "http://127.0.0.1:1367"] };

describe("tailscale status", () => {
  it("reads a running Mac and strips the trailing dot", () => {
    expect(parseStatus(RUNNING)).toEqual({
      state: "running",
      dnsName: "carlos-mbp.tail3f9a.ts.net",
      hostName: "carlos-mbp",
    });
  });

  it("reads a signed out or stopped Mac", () => {
    expect(parseStatus(JSON.stringify({ BackendState: "NeedsLogin", Self: {} })).state).toBe(
      "signedOut",
    );
    expect(parseStatus(JSON.stringify({ BackendState: "Stopped" }))).toEqual({
      state: "stopped",
      dnsName: null,
      hostName: null,
    });
    expect(parseStatus("failed to connect to local tailscaled").state).toBe("stopped");
    expect(parseStatus("").state).toBe("stopped");
  });

  it("has no address while running without a DNS name", () => {
    const status = parseStatus(JSON.stringify({ BackendState: "Running", Self: { DNSName: "" } }));
    expect(status.dnsName).toBeNull();
  });
});

describe("tailscale serve", () => {
  it("builds the serve command", () => {
    expect(serveArgs(443, target)).toEqual(["serve", "--bg", "--https=443", target]);
  });

  it("reads what a port proxies to", () => {
    expect(servedTarget(JSON.parse(serving(target)), host, 443)).toBe(target);
    expect(servedTarget({}, host, 443)).toBeNull();
  });

  it("decides whether to serve, keep or leave the port alone", () => {
    expect(serveDecision(serving(target), options)).toBe("ours");
    expect(serveDecision(serving("http://127.0.0.1:1367"), options)).toBe("stale");
    expect(serveDecision(serving("http://127.0.0.1:3000"), options)).toBe("busy");
    expect(serveDecision(JSON.stringify({ TCP: { "443": { TCPForward: "x:1" } } }), options)).toBe(
      "busy",
    );
    expect(serveDecision("{}", options)).toBe("free");
    expect(serveDecision("", options)).toBe("free");
    expect(serveDecision("not json", options)).toBe("unreadable");
  });

  it("finds the link to turn on HTTPS", () => {
    const output =
      "Serve is not enabled on your tailnet.\nTo enable, visit:\n\n         https://login.tailscale.com/f/serve?node=nAbC123\n";
    expect(serveEnableUrl(output)).toBe("https://login.tailscale.com/f/serve?node=nAbC123");
    expect(serveEnableUrl("Available within your tailnet")).toBeNull();
  });
});
