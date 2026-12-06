import { describe, expect, it } from "vite-plus/test";
import type { MemoryStatus } from "@native/memory/types";
import { changePrompt, lookupPrompt, memoryChatPlace } from "@/lib/memory-chat";

const status: MemoryStatus = {
  state: "ready",
  version: "0.7.5",
  error: null,
  ownMemory: true,
  personal: { name: "me/memory", count: 3, path: "/m" },
  workspaces: [{ workspaceId: "w2", name: "me/ws-acme-1", count: 2 }],
  projects: [{ projectId: "p1", name: "me/shop-1", count: 4 }],
};

const source = {
  status,
  projects: [{ id: "p1", workspaceId: "w2" }],
  workspaces: [
    { id: "w1", archived: true },
    { id: "w2", archived: false },
    { id: "w3", archived: false },
  ],
  preferredWorkspaceId: "w3",
};

describe("prompts", () => {
  it("asks Claude to look a query up", () => {
    expect(lookupPrompt("  pricing ")).toBe(
      "Look up “pricing” in memory and tell me what you find.",
    );
  });

  it("quotes the memory to change", () => {
    const prompt = changePrompt({
      title: "Seats are billed monthly",
      body: "Never prorated.\n\nWhy: finance.",
      path: "k/seats.md",
      source: { layer: "project", name: "me/shop-1", label: "shop" },
    });
    expect(prompt).toContain("“Seats are billed monthly” (shop memory, k/seats.md)");
    expect(prompt).toContain("> Never prorated.\n>\n> Why: finance.");
    expect(prompt).toContain("Ask me what should change");
  });
});

describe("memoryChatPlace", () => {
  it("opens a project memory in a chat about that project", () => {
    const hit = { brain: "me/shop-1", source: { layer: "project" as const, name: "", label: "" } };
    expect(memoryChatPlace(hit, source)).toEqual({ workspaceId: "w2", projectId: "p1" });
  });

  it("opens a workspace memory in that workspace", () => {
    const hit = {
      brain: "me/ws-acme-1",
      source: { layer: "workspace" as const, name: "", label: "" },
    };
    expect(memoryChatPlace(hit, source)).toEqual({ workspaceId: "w2" });
  });

  it("uses the workspace you are in for Personal memories", () => {
    const hit = { brain: "me/memory", source: { layer: "personal" as const, name: "", label: "" } };
    expect(memoryChatPlace(hit, source)).toEqual({ workspaceId: "w3" });
    expect(memoryChatPlace(null, { ...source, preferredWorkspaceId: "w1" })).toEqual({
      workspaceId: "w2",
    });
  });

  it("needs a workspace", () => {
    expect(memoryChatPlace(null, { ...source, workspaces: [] })).toBeNull();
  });
});
