import { describe, expect, it } from "vite-plus/test";
import { clipText, isTaskHost, keyCodeFor, webAddress } from "@native/browser/page-scripts";

describe("isTaskHost", () => {
  it("accepts the task's own .nex and .localhost addresses and their services", () => {
    expect(isTaskHost("fix-tax.nex", "fix-tax")).toBe(true);
    expect(isTaskHost("api.fix-tax.nex", "fix-tax")).toBe(true);
    expect(isTaskHost("Fix-Tax.localhost", "fix-tax")).toBe(true);
  });

  it("refuses other tasks, plain localhost and outside sites", () => {
    expect(isTaskHost("other.nex", "fix-tax")).toBe(false);
    expect(isTaskHost("notfix-tax.nex", "fix-tax")).toBe(false);
    expect(isTaskHost("localhost", "fix-tax")).toBe(false);
    expect(isTaskHost("example.com", "fix-tax")).toBe(false);
    expect(isTaskHost("fix-tax.nex", null)).toBe(false);
  });
});

describe("webAddress", () => {
  it("takes only full http and https addresses", () => {
    expect(webAddress("http://fix-tax.nex/login")?.hostname).toBe("fix-tax.nex");
    expect(webAddress("https://example.com")?.protocol).toBe("https:");
    expect(webAddress("file:///etc/passwd")).toBeNull();
    expect(webAddress("javascript:alert(1)")).toBeNull();
    expect(webAddress("fix-tax.nex")).toBeNull();
  });
});

describe("keyCodeFor", () => {
  it("maps key names to Electron key codes", () => {
    expect(keyCodeFor("Enter")).toBe("Enter");
    expect(keyCodeFor("arrowdown")).toBe("Down");
    expect(keyCodeFor("Esc")).toBe("Escape");
    expect(keyCodeFor("F13")).toBeNull();
  });
});

describe("clipText", () => {
  it("cuts long page text and says so", () => {
    expect(clipText("short", 10)).toBe("short");
    expect(clipText("a".repeat(20), 10)).toBe(
      `${"a".repeat(10)}\n… (page text cut at 10 characters)`,
    );
  });
});
