import { describe, expect, it } from "vite-plus/test";
import {
  parseResolver,
  registerCommands,
  resolverContents,
  resolverMatches,
  unregisterCommands,
} from "@native/environments/resolver-file";

const OTHER = "domain nex\nsearch nex\nnameserver 127.0.0.1\nport 2053\n";

describe("resolver file", () => {
  it("points .nex at Nex's DNS on its port", () => {
    expect(resolverContents(53535)).toBe("nameserver 127.0.0.1\nport 53535\nsearch_order 1\n");
    expect(resolverMatches(resolverContents(53535), 53535)).toBe(true);
  });

  it("reads a resolver file", () => {
    expect(parseResolver(OTHER)).toEqual({
      nameservers: ["127.0.0.1"],
      port: 2053,
      domain: "nex",
      searchOrder: null,
    });
  });

  it("is off when the file is missing, points elsewhere or Nex's DNS isn't listening", () => {
    expect(resolverMatches(null, 53535)).toBe(false);
    expect(resolverMatches(OTHER, 53535)).toBe(false);
    expect(resolverMatches(resolverContents(53536), 53535)).toBe(false);
    expect(resolverMatches(resolverContents(53535), null)).toBe(false);
    expect(resolverMatches("# nex\nnameserver 127.0.0.1\nport 53535\nsearch_order 1", 53535)).toBe(
      true,
    );
  });

  it("writes Nex's file in one admin batch", () => {
    expect(registerCommands("/tmp/nex")).toEqual([
      ["/bin/mkdir", "-p", "/etc/resolver"],
      ["/usr/bin/install", "-m", "0644", "/tmp/nex", "/etc/resolver/nex"],
    ]);
  });

  it("removes only the files that exist on uninstall", () => {
    expect(unregisterCommands("x")).toEqual([["/bin/rm", "-f", "/etc/resolver/nex"]]);
    expect(unregisterCommands(null)).toEqual([]);
  });
});
