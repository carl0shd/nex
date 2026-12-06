import { describe, expect, it } from "vite-plus/test";
import type { AgentSchedule, SavedAgent } from "@native/db/types";
import { AGENT_ICON_NAMES } from "@native/saved-agents/agent-looks";
import { AGENT_EFFORTS, AGENT_MODES } from "@native/saved-agents/draft-input";
import { EFFORTS } from "@/components/composer/effort";
import {
  connectorsPhrase,
  daysText,
  emptyForm,
  formFields,
  formFromAgent,
  formFromDraft,
  formProblem,
  formSchedules,
  minutesText,
  modelPhrase,
  newTrigger,
  nextRunText,
  triggersPhrase,
} from "@/lib/agent-form";
import { AGENT_ICONS, AGENT_SWATCHES, agentColor, agentIconName } from "@/lib/agent-looks";
import { PERMISSION_MODES } from "@/lib/permission-modes";

const text = (phrase: readonly { text: string }[]) => phrase.map((part) => part.text).join("");

const agent: SavedAgent = {
  id: "a1",
  workspaceId: "w1",
  name: "Facturación",
  icon: "briefcase",
  color: "var(--green)",
  instructions: "Sum up the invoices.",
  model: "sonnet-5",
  effort: "high",
  mode: "plan",
  mcpServers: ["Drive"],
  projectId: "p1",
  accountId: null,
  sortOrder: 0,
  createdAt: "",
  updatedAt: "",
};

const monday: AgentSchedule = {
  id: "s1",
  agentId: "a1",
  kind: "schedule",
  rule: { type: "weekly", weekdays: [1], time: "9:00" },
  prompt: "Monthly summary",
  nextRunAt: null,
  lastRunAt: null,
  enabled: true,
};

describe("agent looks", () => {
  it("has an icon for every name the tools accept", () => {
    expect(Object.keys(AGENT_ICONS)).toEqual([...AGENT_ICON_NAMES]);
    expect(AGENT_SWATCHES.every((swatch) => swatch.color.startsWith("var(--"))).toBe(true);
  });

  it("falls back to the default look", () => {
    expect(agentIconName("skull")).toBe("bot");
    expect(agentColor("")).toBe("var(--orange)");
  });

  it("accepts the same efforts and modes as the composer", () => {
    expect([...AGENT_EFFORTS]).toEqual([...EFFORTS]);
    expect([...AGENT_MODES]).toEqual([...PERMISSION_MODES]);
  });
});

describe("forms", () => {
  it("round-trips an agent and its schedules", () => {
    const form = formFromAgent(agent, [monday, { ...monday, id: "other", agentId: "a2" }]);
    expect(form.triggers).toHaveLength(1);
    expect(form.triggers[0]?.time).toBe("09:00");
    expect(formFields(form)).toEqual({
      name: "Facturación",
      icon: "briefcase",
      color: "var(--green)",
      instructions: "Sum up the invoices.",
      model: "sonnet-5",
      effort: "high",
      mode: "plan",
      mcpServers: ["Drive"],
      projectId: "p1",
      accountId: null,
    });
    expect(formSchedules(form)).toEqual([
      {
        id: "s1",
        kind: "schedule",
        rule: { type: "weekly", weekdays: [1], time: "09:00" },
        prompt: "Monthly summary",
        enabled: true,
      },
    ]);
  });

  it("fills a draft over the defaults", () => {
    const form = formFromDraft({ name: "Soporte", mcpServers: null }, "w2");
    expect(form.workspaceId).toBe("w2");
    expect(form.name).toBe("Soporte");
    expect(form.icon).toBe("bot");
    expect(form.mcpServers).toBeNull();
  });

  it("says what is missing before saving", () => {
    const form = emptyForm("w1");
    expect(formProblem(form)).toBe("Give the agent a name");
    const named = { ...form, name: "Soporte" };
    expect(formProblem(named)).toBeNull();
    const noDays = { ...newTrigger("schedule"), weekdays: [] };
    expect(formProblem({ ...named, triggers: [noDays] })).toBe("A schedule needs a day and a time");
    const noMinutes = { ...newTrigger("interval"), minutes: 0 };
    expect(formProblem({ ...named, triggers: [noMinutes] })).toBe(
      "An interval needs a number of minutes",
    );
  });
});

describe("schedule words", () => {
  it("names the days", () => {
    expect(daysText([0, 1, 2, 3, 4, 5, 6])).toBe("every day");
    expect(daysText([5, 1, 2, 3, 4])).toBe("on weekdays");
    expect(daysText([6, 0])).toBe("on weekends");
    expect(daysText([1])).toBe("every Monday");
    expect(daysText([0, 1, 3])).toBe("on Monday, Wednesday and Sunday");
  });

  it("names the interval", () => {
    expect(minutesText(1)).toBe("every minute");
    expect(minutesText(15)).toBe("every 15 minutes");
    expect(minutesText(60)).toBe("every hour");
    expect(minutesText(180)).toBe("every 3 hours");
    expect(minutesText(2880)).toBe("every 2 days");
  });

  it("says when it runs next", () => {
    const now = new Date(2026, 11, 5, 12, 0);
    expect(nextRunText(null, now)).toBeNull();
    expect(nextRunText(new Date(2026, 11, 5, 18, 30).toISOString(), now)).toBe(
      "Next today at 18:30",
    );
    expect(nextRunText(new Date(2026, 11, 6, 9, 0).toISOString(), now)).toBe(
      "Next tomorrow at 09:00",
    );
    expect(nextRunText(new Date(2026, 11, 7, 9, 0).toISOString(), now)).toBe(
      "Next Monday at 09:00",
    );
  });
});

describe("phrases", () => {
  it("reads the model line", () => {
    expect(text(modelPhrase({ model: null, effort: null, mode: null }))).toBe(
      "Runs with your default model and mode",
    );
    expect(text(modelPhrase({ model: "Sonnet 5", effort: "High", mode: "Ask" }))).toBe(
      "Runs on Sonnet 5 at high effort in Ask mode",
    );
  });

  it("reads the connectors line", () => {
    expect(text(connectorsPhrase(null))).toBe("Can use every connector");
    expect(text(connectorsPhrase([]))).toBe("Uses no connectors");
    expect(text(connectorsPhrase(["Drive", "Gmail", "Slack"]))).toBe(
      "Can use Drive, Gmail and Slack",
    );
  });

  it("reads the triggers line", () => {
    expect(text(triggersPhrase([]))).toBe("Runs when you start it");
    const interval = { ...newTrigger("interval"), minutes: 30 };
    const paused = { ...newTrigger("schedule"), enabled: false };
    expect(text(triggersPhrase([newTrigger("schedule"), interval, paused]))).toBe(
      "Also runs by itself every Monday at 09:00 and every 30 minutes",
    );
  });
});
