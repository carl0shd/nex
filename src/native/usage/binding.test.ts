import { homedir } from "os";
import { join } from "path";
import { describe, expect, it } from "vite-plus/test";
import { keychainServiceFor } from "@native/usage/binding";

describe("keychainServiceFor", () => {
  it("uses the plain entry for the default config dir", () => {
    expect(keychainServiceFor(join(homedir(), ".claude"))).toBe("Claude Code-credentials");
  });

  it("suffixes the sha256 of any other config dir, as Claude Code does", () => {
    expect(keychainServiceFor("/Users/someone/.nex/accounts/work")).toBe(
      "Claude Code-credentials-b822e5de",
    );
  });
});
