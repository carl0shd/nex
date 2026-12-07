import { describe, expect, it } from "vite-plus/test";
import { DEV_INSTANCE, RELEASE_INSTANCE, selectEnvInstance } from "@native/environments/instance";
import {
  clearDeviceCookie,
  deviceCookie,
  deviceCookieName,
  hashToken,
  newToken,
  firstKnown,
  readCookie,
  readCookies,
  sameHash,
} from "./auth";

describe("phone auth", () => {
  it("makes long random tokens", () => {
    const token = newToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newToken()).not.toBe(token);
  });

  it("hashes tokens the same way every time", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken("abc")).not.toBe(hashToken("abd"));
  });

  it("compares hashes", () => {
    expect(sameHash(hashToken("a"), hashToken("a"))).toBe(true);
    expect(sameHash(hashToken("a"), hashToken("b"))).toBe(false);
    expect(sameHash("short", hashToken("a"))).toBe(false);
  });

  it("reads one cookie among several", () => {
    const header = 'theme=dark; nex-device=tok_123; other="x"';
    expect(readCookie(header, "nex-device")).toBe("tok_123");
    expect(readCookie(header, "other")).toBe("x");
    expect(readCookie('nex-device="quoted"', "nex-device")).toBe("quoted");
    expect(readCookie("my-nex-device=1", "nex-device")).toBeNull();
    expect(readCookie("nex-device=", "nex-device")).toBeNull();
    expect(readCookie(undefined, "nex-device")).toBeNull();
    expect(readCookies("nex-device=a; x=1; nex-device=b; nex-device=", "nex-device")).toEqual([
      "a",
      "b",
    ]);
    expect(
      firstKnown("nex-device=a; nex-device=b", "nex-device", (v) => (v === "b" ? 1 : null)),
    ).toEqual({ value: "b", found: 1 });
    expect(firstKnown("nex-device=a", "nex-device", () => null)).toBeNull();
  });

  it("writes an HttpOnly strict cookie, Secure only on https", () => {
    const plain = deviceCookie("tok", { secure: false });
    expect(plain).toContain("nex-device=tok");
    expect(plain).toContain("HttpOnly");
    expect(plain).toContain("SameSite=Strict");
    expect(plain).toContain("Path=/");
    expect(plain).not.toContain("Secure");
    expect(deviceCookie("tok", { secure: true })).toContain("; Secure");
    expect(clearDeviceCookie({ secure: false })).toContain("Max-Age=0");
  });

  it("names the cookie per instance, so Nex Dev never signs the installed app out", () => {
    expect(deviceCookieName()).toBe("nex-device");
    selectEnvInstance(DEV_INSTANCE);
    try {
      expect(deviceCookieName()).toBe("nexdev-device");
      expect(deviceCookie("tok", { secure: false })).toMatch(/^nexdev-device=tok;/);
    } finally {
      selectEnvInstance(RELEASE_INSTANCE);
    }
  });
});
