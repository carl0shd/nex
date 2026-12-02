import { describe, expect, it } from "vite-plus/test";
import {
  addressesRegistered,
  parseResolver,
  registerCommands,
  resolverContents,
  resolverMatches,
  unregisterCommands,
} from "@native/environments/resolver-file";

const APPLE = "domain nex\nsearch nex\nnameserver 127.0.0.1\nport 2053\n";
const CLEAN = { discovery: false, legacy: false, gatewayRules: false, gatewayDaemon: false };
const LEFTOVERS = { discovery: true, legacy: true, gatewayRules: true, gatewayDaemon: true };

describe("resolver file", () => {
  it("points .nex at Nex's DNS on its port", () => {
    expect(resolverContents(53535)).toBe("nameserver 127.0.0.1\nport 53535\nsearch_order 1\n");
    expect(resolverMatches(resolverContents(53535), 53535)).toBe(true);
  });

  it("reads a resolver file", () => {
    expect(parseResolver(APPLE)).toEqual({
      nameservers: ["127.0.0.1"],
      port: 2053,
      domain: "nex",
      searchOrder: null,
    });
  });

  it("is off when the file is missing, points elsewhere or Nex's DNS isn't listening", () => {
    expect(resolverMatches(null, 53535)).toBe(false);
    expect(resolverMatches(APPLE, 53535)).toBe(false);
    expect(resolverMatches(resolverContents(53536), 53535)).toBe(false);
    expect(resolverMatches(resolverContents(53535), null)).toBe(false);
    expect(resolverMatches("# nex\nnameserver 127.0.0.1\nport 53535\nsearch_order 1", 53535)).toBe(
      true,
    );
  });

  it("needs what Apple container left behind gone", () => {
    const nex = resolverContents(53535);
    expect(addressesRegistered({ nex, ...CLEAN }, 53535)).toBe(true);
    expect(addressesRegistered({ nex, ...CLEAN, gatewayDaemon: true }, 53535)).toBe(false);
    expect(addressesRegistered({ nex, ...CLEAN, discovery: true }, 53535)).toBe(false);
  });

  it("writes Nex's file and clears Apple container's leftovers in one admin batch", () => {
    expect(registerCommands("/tmp/nex", { nex: null, ...LEFTOVERS })).toEqual([
      ["/bin/mkdir", "-p", "/etc/resolver"],
      ["/usr/bin/install", "-m", "0644", "/tmp/nex", "/etc/resolver/nex"],
      [
        "/bin/rm",
        "-f",
        "/etc/resolver/containerization.nexsvc",
        "/etc/resolver/containerization.nex",
        "/etc/pf.anchors/nex",
        "/Library/LaunchDaemons/com.nex.app.container-dns.plist",
      ],
      ["/sbin/pfctl", "-a", "com.apple/nex", "-F", "all"],
    ]);
    expect(registerCommands("/tmp/nex", { nex: null, ...CLEAN })).toHaveLength(2);
  });

  it("removes only the files that exist on uninstall", () => {
    expect(unregisterCommands({ nex: "x", ...CLEAN })).toEqual([
      ["/bin/rm", "-f", "/etc/resolver/nex"],
    ]);
    expect(unregisterCommands({ nex: null, ...CLEAN })).toEqual([]);
  });
});
