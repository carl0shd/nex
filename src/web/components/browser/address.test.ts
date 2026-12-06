import { describe, expect, it } from "vite-plus/test";
import { isLocalHost, normalizeAddress, splitUrl } from "@/components/browser/address";

describe("normalizeAddress", () => {
  it("keeps web addresses with a scheme", () => {
    expect(normalizeAddress(" https://example.com/a ")).toBe("https://example.com/a");
    expect(normalizeAddress("http://taska.nex")).toBe("http://taska.nex");
  });

  it("refuses schemes the browser shouldn't open", () => {
    expect(normalizeAddress("file:///etc/passwd")).toBeNull();
    expect(normalizeAddress("javascript://alert(1)")).toBeNull();
    expect(normalizeAddress("   ")).toBeNull();
  });

  it("opens local addresses over http", () => {
    expect(normalizeAddress("localhost:5173/pricing")).toBe("http://localhost:5173/pricing");
    expect(normalizeAddress("taska.nex")).toBe("http://taska.nex");
    expect(normalizeAddress("api.taska.localhost:1375")).toBe("http://api.taska.localhost:1375");
    expect(normalizeAddress("127.0.0.1:8000")).toBe("http://127.0.0.1:8000");
  });

  it("opens other hosts over https", () => {
    expect(normalizeAddress("example.com")).toBe("https://example.com");
    expect(normalizeAddress("docs.example.com/guide?x=1")).toBe(
      "https://docs.example.com/guide?x=1",
    );
  });

  it("searches for anything else", () => {
    expect(normalizeAddress("tailwind grid")).toBe(
      "https://www.google.com/search?q=tailwind%20grid",
    );
    expect(normalizeAddress("react")).toBe("https://www.google.com/search?q=react");
  });

  it("keeps about:blank", () => {
    expect(normalizeAddress("about:blank")).toBe("about:blank");
  });
});

describe("isLocalHost", () => {
  it("knows loopback, private and task addresses", () => {
    expect(isLocalHost("localhost")).toBe(true);
    expect(isLocalHost("192.168.1.4")).toBe(true);
    expect(isLocalHost("web.taska.nex")).toBe(true);
    expect(isLocalHost("example.com")).toBe(false);
  });
});

describe("splitUrl", () => {
  it("splits the host from the rest", () => {
    expect(splitUrl("http://localhost:5173/pricing?x=1")).toEqual({
      host: "localhost:5173",
      rest: "/pricing?x=1",
      secure: false,
    });
    expect(splitUrl("https://example.com/")).toEqual({
      host: "example.com",
      rest: "",
      secure: true,
    });
  });

  it("returns what it can't parse as the host", () => {
    expect(splitUrl("not a url")).toEqual({ host: "not a url", rest: "", secure: false });
  });
});
