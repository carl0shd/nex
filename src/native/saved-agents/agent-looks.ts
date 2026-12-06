export const AGENT_ICON_NAMES = [
  "bot",
  "briefcase",
  "building",
  "code",
  "rocket",
  "sparkles",
  "zap",
  "flame",
  "leaf",
  "globe",
  "house",
  "heart",
  "coffee",
  "gamepad",
  "book",
  "flask",
] as const;

export type AgentIconName = (typeof AGENT_ICON_NAMES)[number];

export const AGENT_COLORS = {
  orange: "var(--orange)",
  green: "var(--green)",
  blue: "var(--blue)",
  violet: "var(--violet)",
  red: "var(--red)",
  claude: "var(--claude)",
  gray: "var(--ink-3)",
} as const;

export type AgentColorName = keyof typeof AGENT_COLORS;

export const AGENT_COLOR_NAMES = Object.keys(AGENT_COLORS) as AgentColorName[];

export const DEFAULT_AGENT_ICON: AgentIconName = "bot";
export const DEFAULT_AGENT_COLOR: string = AGENT_COLORS.orange;

export function isAgentIcon(name: string): name is AgentIconName {
  return (AGENT_ICON_NAMES as readonly string[]).includes(name);
}

export function agentColorValue(name: string): string | null {
  const key = name.trim().toLowerCase();
  if (Object.hasOwn(AGENT_COLORS, key)) return AGENT_COLORS[key as AgentColorName];
  return (Object.values(AGENT_COLORS) as string[]).includes(name) ? name : null;
}
