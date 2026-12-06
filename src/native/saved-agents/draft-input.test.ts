import { describe, expect, it } from "vite-plus/test";
import {
  draftSchedules,
  findByName,
  firstUserText,
  sanitizeDraft,
} from "@native/saved-agents/draft-input";

const projects = [
  { id: "p1", name: "argo" },
  { id: "p2", name: "Billing" },
];
const context = { workspaceId: "w1", projects };

describe("findByName", () => {
  it("matches an id or a name in any case", () => {
    expect(findByName(projects, "p2")?.name).toBe("Billing");
    expect(findByName(projects, "billing")?.id).toBe("p2");
    expect(findByName(projects, "nope")).toBeNull();
    expect(findByName(projects, "  ")).toBeNull();
  });
});

describe("sanitizeDraft", () => {
  it("keeps the fields it understands", () => {
    expect(
      sanitizeDraft(
        {
          name: "  Facturación ",
          icon: "briefcase",
          color: "green",
          instructions: "Summarize the invoices.",
          model: "sonnet",
          effort: "max",
          mode: "plan",
          connectors: ["Drive", "Drive", "Gmail"],
          project: "ARGO",
        },
        context,
      ),
    ).toEqual({
      workspaceId: "w1",
      name: "Facturación",
      icon: "briefcase",
      color: "var(--green)",
      instructions: "Summarize the invoices.",
      model: "sonnet",
      effort: "max",
      mode: "plan",
      mcpServers: ["Drive", "Gmail"],
      projectId: "p1",
    });
  });

  it("drops values it doesn't know", () => {
    expect(
      sanitizeDraft(
        { icon: "skull", color: "#ff0000", effort: "huge", mode: "yolo", name: 4 },
        context,
      ),
    ).toEqual({ workspaceId: "w1" });
  });

  it("reads every connector and no project", () => {
    expect(sanitizeDraft({ connectors: "all", project: "none" }, context)).toEqual({
      workspaceId: "w1",
      mcpServers: null,
      projectId: null,
    });
  });
});

describe("draftSchedules", () => {
  it("reads weekly and interval schedules", () => {
    expect(
      draftSchedules([
        { kind: "schedule", weekdays: ["monday", "fri", 1], time: "9:00", prompt: " Check " },
        { kind: "interval", minutes: 15 },
      ]),
    ).toEqual([
      {
        kind: "schedule",
        rule: { type: "weekly", weekdays: [1, 5], time: "9:00" },
        prompt: "Check",
        enabled: true,
      },
      { kind: "interval", rule: { type: "every", minutes: 15 }, prompt: "", enabled: true },
    ]);
  });

  it("skips schedules with no valid time", () => {
    expect(
      draftSchedules([
        { kind: "schedule", weekdays: [], time: "9:00" },
        { kind: "interval", minutes: 0 },
        "every day",
      ]),
    ).toEqual([]);
  });
});

describe("firstUserText", () => {
  it("finds the first message the user typed", () => {
    expect(
      firstUserText([
        { type: "system" },
        { type: "user", isMeta: true, message: { content: "Caveat" } },
        { type: "user", message: { content: "<command-name>/mcp</command-name>" } },
        {
          type: "user",
          message: {
            content: [
              { type: "text", text: "[Image 1: chart.png]\nSum up the invoices" },
              { type: "image" },
            ],
          },
        },
        { type: "user", message: { content: "Later" } },
      ]),
    ).toBe("Sum up the invoices");
  });

  it("is empty without one", () => {
    expect(firstUserText([{ type: "assistant" }])).toBe("");
  });
});
