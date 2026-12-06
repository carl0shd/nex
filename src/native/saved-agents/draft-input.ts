import type { AgentDraft, AgentScheduleInput, ScheduleRule } from "@native/db/types";
import { agentColorValue, isAgentIcon } from "@native/saved-agents/agent-looks";
import { validRule } from "@native/saved-agents/schedule-rule";

export const AGENT_EFFORTS = ["low", "medium", "high", "xhigh", "max", "ultracode"] as const;
export const AGENT_MODES = ["plan", "manual", "dontask", "edits", "auto", "bypass"] as const;
export const WEEKDAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

const NAME_MAX = 60;
const INSTRUCTIONS_MAX = 8000;
const PROMPT_MAX = 2000;
const MODEL_MAX = 80;
const SCHEDULES_MAX = 8;

export interface DraftProject {
  id: string;
  name: string;
}

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | "" =>
  typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : "";

export function findByName<T extends { id: string; name: string }>(
  items: readonly T[],
  wanted: string,
): T | null {
  const key = wanted.trim().toLowerCase();
  if (!key) return null;
  return (
    items.find((item) => item.id === wanted.trim()) ??
    items.find((item) => item.name.toLowerCase() === key) ??
    null
  );
}

function weekday(value: unknown): number | null {
  if (typeof value === "number")
    return Number.isInteger(value) && value >= 0 && value < 7 ? value : null;
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase();
  const index = WEEKDAY_NAMES.findIndex((name) => name === key || name.slice(0, 3) === key);
  return index >= 0 ? index : null;
}

function scheduleRule(raw: Record<string, unknown>): ScheduleRule | null {
  const minutes = Number(raw.minutes);
  if (raw.kind === "interval" || (raw.kind === undefined && Number.isFinite(minutes))) {
    const rule: ScheduleRule = { type: "every", minutes: Math.round(minutes) };
    return validRule(rule) ? rule : null;
  }
  const days = Array.isArray(raw.weekdays) ? raw.weekdays : [];
  const weekdays = [...new Set(days.map(weekday).filter((day) => day !== null))].toSorted(
    (a, b) => a - b,
  );
  const rule: ScheduleRule = { type: "weekly", weekdays, time: text(raw.time, 5) };
  return validRule(rule) ? rule : null;
}

export function draftSchedules(value: unknown): AgentScheduleInput[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, SCHEDULES_MAX).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const raw = item as Record<string, unknown>;
    const rule = scheduleRule(raw);
    if (!rule) return [];
    return [
      {
        kind: rule.type === "every" ? ("interval" as const) : ("schedule" as const),
        rule,
        prompt: text(raw.prompt, PROMPT_MAX),
        enabled: true,
      },
    ];
  });
}

function connectors(value: unknown): string[] | null | undefined {
  if (value === null || value === "all") return null;
  if (!Array.isArray(value)) return undefined;
  return [...new Set(value.map((name) => text(name, NAME_MAX)).filter(Boolean))];
}

export function sanitizeDraft(
  input: Record<string, unknown>,
  context: { workspaceId: string; projects: readonly DraftProject[] },
): AgentDraft {
  const draft: AgentDraft = { workspaceId: context.workspaceId };
  const name = text(input.name, NAME_MAX);
  if (name) draft.name = name;
  if (typeof input.icon === "string" && isAgentIcon(input.icon)) draft.icon = input.icon;
  const color = typeof input.color === "string" ? agentColorValue(input.color) : null;
  if (color) draft.color = color;
  const instructions = text(input.instructions, INSTRUCTIONS_MAX);
  if (instructions) draft.instructions = instructions;
  const model = text(input.model, MODEL_MAX);
  if (model) draft.model = model;
  const effort = oneOf(input.effort, AGENT_EFFORTS);
  if (effort) draft.effort = effort;
  const mode = oneOf(input.mode, AGENT_MODES);
  if (mode) draft.mode = mode;
  const servers = connectors(input.connectors);
  if (servers !== undefined) draft.mcpServers = servers;
  if (typeof input.project === "string") {
    draft.projectId = findByName(context.projects, input.project)?.id ?? null;
  }
  const schedules = draftSchedules(input.schedules);
  if (schedules.length) draft.schedules = schedules;
  return draft;
}

const IMAGE_LINE = /^\[Image \d+: [^\]]*\]$/;

function partText(part: unknown): string {
  if (!part || typeof part !== "object") return "";
  const { type, text: value } = part as { type?: unknown; text?: unknown };
  return type === "text" && typeof value === "string" ? value : "";
}

export function firstUserText(entries: readonly unknown[]): string {
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const { type, isMeta, message } = entry as {
      type?: unknown;
      isMeta?: unknown;
      message?: { content?: unknown };
    };
    if (type !== "user" || isMeta === true) continue;
    const content = message?.content;
    const raw =
      typeof content === "string"
        ? content
        : Array.isArray(content)
          ? content.map(partText).join("\n")
          : "";
    const cleaned = raw
      .split("\n")
      .filter((line) => !IMAGE_LINE.test(line.trim()))
      .join("\n")
      .trim();
    if (cleaned && !cleaned.startsWith("<")) return cleaned.slice(0, INSTRUCTIONS_MAX);
  }
  return "";
}
