import type {
  AgentDraft,
  AgentSchedule,
  AgentScheduleInput,
  SavedAgent,
  SavedAgentFields,
  ScheduleRule,
} from "@native/db/types";
import type { AgentIconName } from "@native/saved-agents/agent-looks";
import { parseTime, validRule } from "@native/saved-agents/schedule-rule";
import { agentColor, agentIconName } from "@/lib/agent-looks";
import type { Phrase } from "@/lib/project-summary";

export type TriggerKind = AgentSchedule["kind"];

export interface TriggerForm {
  key: string;
  id?: string;
  kind: TriggerKind;
  weekdays: number[];
  time: string;
  minutes: number;
  prompt: string;
  enabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
}

export interface AgentForm {
  workspaceId: string;
  name: string;
  icon: AgentIconName;
  color: string;
  instructions: string;
  model: string;
  effort: string;
  mode: string;
  mcpServers: string[] | null;
  projectId: string | null;
  accountId: string | null;
  triggers: TriggerForm[];
}

export const WEEK_ORDER: readonly number[] = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEKDAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
const WORKDAYS = [1, 2, 3, 4, 5];
const DEFAULT_TIME = "09:00";
const DEFAULT_MINUTES = 15;

let triggerSeed = 0;
const triggerKey = () => `trigger-${(triggerSeed += 1)}`;

export function newTrigger(kind: TriggerKind): TriggerForm {
  return {
    key: triggerKey(),
    kind,
    weekdays: kind === "schedule" ? [1] : [],
    time: DEFAULT_TIME,
    minutes: DEFAULT_MINUTES,
    prompt: "",
    enabled: true,
    nextRunAt: null,
    lastRunAt: null,
  };
}

function triggerFrom(
  input: Pick<AgentScheduleInput, "kind" | "rule" | "prompt" | "enabled"> &
    Partial<Pick<AgentSchedule, "id" | "nextRunAt" | "lastRunAt">>,
): TriggerForm {
  const base = newTrigger(input.kind);
  const rule = input.rule;
  return {
    ...base,
    id: input.id,
    weekdays: rule.type === "weekly" ? [...rule.weekdays] : base.weekdays,
    time: rule.type === "weekly" ? normalizeTime(rule.time) : base.time,
    minutes: rule.type === "every" ? rule.minutes : base.minutes,
    prompt: input.prompt,
    enabled: input.enabled,
    nextRunAt: input.nextRunAt ?? null,
    lastRunAt: input.lastRunAt ?? null,
  };
}

function normalizeTime(time: string): string {
  const parsed = parseTime(time);
  if (!parsed) return time;
  return `${String(parsed.hours).padStart(2, "0")}:${String(parsed.minutes).padStart(2, "0")}`;
}

export function emptyForm(workspaceId: string): AgentForm {
  return {
    workspaceId,
    name: "",
    icon: agentIconName(null),
    color: agentColor(null),
    instructions: "",
    model: "",
    effort: "",
    mode: "",
    mcpServers: null,
    projectId: null,
    accountId: null,
    triggers: [],
  };
}

export function formFromAgent(agent: SavedAgent, schedules: readonly AgentSchedule[]): AgentForm {
  return {
    workspaceId: agent.workspaceId,
    name: agent.name,
    icon: agentIconName(agent.icon),
    color: agentColor(agent.color),
    instructions: agent.instructions,
    model: agent.model,
    effort: agent.effort,
    mode: agent.mode,
    mcpServers: agent.mcpServers,
    projectId: agent.projectId,
    accountId: agent.accountId,
    triggers: schedules
      .filter((schedule) => schedule.agentId === agent.id)
      .map((schedule) => triggerFrom(schedule)),
  };
}

export function formFromDraft(draft: AgentDraft, fallbackWorkspaceId: string): AgentForm {
  const base = emptyForm(draft.workspaceId ?? fallbackWorkspaceId);
  return {
    ...base,
    name: draft.name ?? base.name,
    icon: agentIconName(draft.icon),
    color: agentColor(draft.color),
    instructions: draft.instructions ?? base.instructions,
    model: draft.model ?? base.model,
    effort: draft.effort ?? base.effort,
    mode: draft.mode ?? base.mode,
    mcpServers: draft.mcpServers === undefined ? base.mcpServers : draft.mcpServers,
    projectId: draft.projectId ?? null,
    accountId: draft.accountId ?? null,
    triggers: (draft.schedules ?? []).map((schedule) => triggerFrom(schedule)),
  };
}

export function triggerRule(trigger: TriggerForm): ScheduleRule {
  return trigger.kind === "interval"
    ? { type: "every", minutes: trigger.minutes }
    : {
        type: "weekly",
        weekdays: trigger.weekdays.toSorted((a, b) => a - b),
        time: trigger.time,
      };
}

export const triggerValid = (trigger: TriggerForm) => validRule(triggerRule(trigger));

export function formProblem(form: AgentForm): string | null {
  if (!form.name.trim()) return "Give the agent a name";
  if (!form.workspaceId) return "Pick a workspace";
  const broken = form.triggers.find((trigger) => !triggerValid(trigger));
  if (broken) {
    return broken.kind === "interval"
      ? "An interval needs a number of minutes"
      : "A schedule needs a day and a time";
  }
  return null;
}

export function formFields(form: AgentForm): SavedAgentFields {
  return {
    name: form.name.trim(),
    icon: form.icon,
    color: form.color,
    instructions: form.instructions.trim(),
    model: form.model,
    effort: form.effort,
    mode: form.mode,
    mcpServers: form.mcpServers,
    projectId: form.projectId,
    accountId: form.accountId,
  };
}

export function formSchedules(form: AgentForm): AgentScheduleInput[] {
  return form.triggers.map((trigger) => ({
    ...(trigger.id && { id: trigger.id }),
    kind: trigger.kind,
    rule: triggerRule(trigger),
    prompt: trigger.prompt.trim(),
    enabled: trigger.enabled,
  }));
}

function sameDays(a: readonly number[], b: readonly number[]) {
  return a.length === b.length && a.every((day) => b.includes(day));
}

export function daysText(weekdays: readonly number[]): string {
  if (weekdays.length === 7) return "every day";
  if (sameDays(weekdays, WORKDAYS)) return "on weekdays";
  if (sameDays(weekdays, [0, 6])) return "on weekends";
  const names = WEEK_ORDER.filter((day) => weekdays.includes(day)).map(
    (day) => WEEKDAY_LONG[day] ?? "",
  );
  if (names.length === 1) return `every ${names[0]}`;
  return `on ${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function minutesText(minutes: number): string {
  if (minutes === 1) return "every minute";
  if (minutes % 60 !== 0) return `every ${minutes} minutes`;
  const hours = minutes / 60;
  if (hours === 1) return "every hour";
  if (hours % 24 !== 0) return `every ${hours} hours`;
  return hours === 24 ? "every day" : `every ${hours / 24} days`;
}

export function ruleText(rule: ScheduleRule): string {
  if (rule.type === "every") return minutesText(rule.minutes);
  return `${daysText(rule.weekdays)} at ${normalizeTime(rule.time)}`;
}

export function triggerText(trigger: TriggerForm): string {
  return triggerValid(trigger) ? ruleText(triggerRule(trigger)) : "not set yet";
}

export function nextRunText(nextRunAt: string | null, now: Date): string | null {
  if (!nextRunAt) return null;
  const at = new Date(nextRunAt);
  if (Number.isNaN(at.getTime())) return null;
  const time = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
  const startOf = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOf(at) - startOf(now)) / 86_400_000);
  if (days <= 0) return `Next today at ${time}`;
  if (days === 1) return `Next tomorrow at ${time}`;
  if (days < 7) return `Next ${WEEKDAY_LONG[at.getDay()]} at ${time}`;
  return `Next on ${at.toLocaleDateString(undefined, { month: "short", day: "numeric" })} at ${time}`;
}

const named = (text: string) => ({ text, name: true });

function listed(items: readonly string[]): Phrase {
  return items.flatMap((item, index) => [
    ...(index === 0 ? [] : [{ text: index === items.length - 1 ? " and " : ", " }]),
    named(item),
  ]);
}

export function modelPhrase(parts: {
  model: string | null;
  effort: string | null;
  mode: string | null;
}): Phrase {
  if (!parts.model && !parts.effort && !parts.mode) {
    return [{ text: "Runs with " }, named("your default model and mode")];
  }
  return [
    { text: "Runs on " },
    named(parts.model ?? "your default model"),
    ...(parts.effort ? [{ text: " at " }, named(`${parts.effort.toLowerCase()} effort`)] : []),
    ...(parts.mode ? [{ text: " in " }, named(parts.mode), { text: " mode" }] : []),
  ];
}

export function projectPhrase(project: string | null): Phrase {
  return project ? [{ text: "Works in " }, named(project)] : [{ text: "Works without a project" }];
}

export function connectorsPhrase(servers: readonly string[] | null): Phrase {
  if (servers === null) return [{ text: "Can use " }, named("every connector")];
  if (servers.length === 0) return [{ text: "Uses no connectors" }];
  return [{ text: "Can use " }, ...listed(servers)];
}

export function accountPhrase(account: string | null): Phrase {
  return [{ text: "Signs in with " }, named(account ?? "your default account")];
}

export function triggersPhrase(triggers: readonly TriggerForm[]): Phrase {
  const running = triggers.filter((trigger) => trigger.enabled);
  if (running.length === 0) return [{ text: "Runs when you start it" }];
  return [{ text: "Also runs by itself " }, ...listed(running.map(triggerText))];
}
