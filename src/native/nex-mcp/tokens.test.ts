import { describe, expect, it } from "vite-plus/test";
import { dropToken, sessionForToken, tokenFor } from "@native/nex-mcp/tokens";

describe("nex mcp tokens", () => {
  it("keeps one token per session so the spawn plan stays the same", () => {
    const token = tokenFor("a");
    expect(tokenFor("a")).toBe(token);
    expect(tokenFor("b")).not.toBe(token);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sessionForToken(token)).toBe("a");
  });

  it("forgets a dropped session and gives it a new token after", () => {
    const token = tokenFor("c");
    dropToken("c");
    expect(sessionForToken(token)).toBeNull();
    expect(tokenFor("c")).not.toBe(token);
  });
});
