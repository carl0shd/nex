import { describe, expect, it } from "vite-plus/test";
import {
  isBrainName,
  ownerOf,
  personalBrainName,
  projectBrainName,
  sanitizeOwner,
  workspaceBrainName,
} from "@native/memory/brain-names";

describe("sanitizeOwner", () => {
  it("keeps a GitHub login as it is", () => {
    expect(sanitizeOwner("carl0shd")).toBe("carl0shd");
  });

  it("turns a local name into a valid owner", () => {
    expect(sanitizeOwner("José Pérez")).toBe("Jose-Perez");
    expect(sanitizeOwner("a.b@c")).toBe("a-b-c");
  });

  it("falls back when nothing usable is left", () => {
    expect(sanitizeOwner("")).toBe("me");
    expect(sanitizeOwner(null)).toBe("me");
    expect(sanitizeOwner("@@@")).toBe("me");
  });
});

describe("memory names", () => {
  it("names the personal memory after its owner", () => {
    expect(personalBrainName("me")).toBe("me/memory");
    expect(ownerOf("me/memory")).toBe("me");
    expect(ownerOf("nope")).toBeNull();
    expect(ownerOf(null)).toBeNull();
  });

  it("gives two projects with the same name different memories", () => {
    const a = projectBrainName("me", { id: "1a2b3c4d-0000", name: "API" });
    const b = projectBrainName("me", { id: "9f8e7d6c-0000", name: "API" });
    expect(a).toBe("me/api-1a2b3c");
    expect(b).toBe("me/api-9f8e7d");
    expect(isBrainName(a)).toBe(true);
  });

  it("marks workspace memories and keeps them valid", () => {
    const name = workspaceBrainName("me", { id: "abcdef12-3456", name: "Slipstream Música" });
    expect(name).toBe("me/ws-slipstream-musica-abcdef");
    expect(isBrainName(name)).toBe(true);
  });

  it("is stable for the same project", () => {
    const project = { id: "77aa88bb-cc", name: "storefront" };
    expect(projectBrainName("me", project)).toBe(projectBrainName("me", project));
  });

  it("survives names with nothing usable", () => {
    expect(projectBrainName("me", { id: "123456789", name: "!!!" })).toBe("me/memory-123456");
  });
});
