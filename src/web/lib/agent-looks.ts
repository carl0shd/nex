import type { LucideIcon } from "lucide-react";
import type { Swatch } from "@/components/atoms/color-swatches";
import {
  AGENT_COLORS,
  AGENT_ICON_NAMES,
  DEFAULT_AGENT_COLOR,
  DEFAULT_AGENT_ICON,
  isAgentIcon,
  type AgentIconName,
} from "@native/saved-agents/agent-looks";
import { WORKSPACE_ICONS } from "@/lib/workspace-icons";

export const AGENT_ICONS = Object.fromEntries(
  AGENT_ICON_NAMES.map((name) => [name, WORKSPACE_ICONS[name]]),
) as Record<AgentIconName, LucideIcon>;

const SWATCH_NAMES: Record<keyof typeof AGENT_COLORS, string> = {
  orange: "Orange",
  green: "Green",
  blue: "Blue",
  violet: "Violet",
  red: "Red",
  claude: "Clay",
  gray: "Gray",
};

export const AGENT_SWATCHES: readonly Swatch[] = (
  Object.keys(AGENT_COLORS) as (keyof typeof AGENT_COLORS)[]
).map((key) => ({ name: SWATCH_NAMES[key], color: AGENT_COLORS[key] }));

export function agentIconName(stored: string | null | undefined): AgentIconName {
  return stored && isAgentIcon(stored) ? stored : DEFAULT_AGENT_ICON;
}

export function agentColor(stored: string | null | undefined): string {
  return stored?.trim() || DEFAULT_AGENT_COLOR;
}
