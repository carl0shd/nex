import { sessionPlace } from "@native/chats/session-place";
import type { Project, Session } from "@native/db/types";

export interface NexToolContext {
  sessionId: string;
  session: Session;
  project: Project;
  codeProject: Project | null;
  workspaceId: string;
}

export interface NexToolResult {
  text: string;
  isError?: boolean;
}

export type NexToolSchema = {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
};

export interface NexTool {
  name: string;
  description: string;
  inputSchema: NexToolSchema;
  available?: (context: NexToolContext) => boolean;
  handler: (
    input: Record<string, unknown>,
    context: NexToolContext,
  ) => Promise<NexToolResult> | NexToolResult;
}

export type NexToolGroup =
  | "view"
  | "task"
  | "notes"
  | "notify"
  | "handoff"
  | "env"
  | "commands"
  | "agents";

export const NEX_MCP_SERVER = "nex";
export const nexToolName = (name: string) => `mcp__${NEX_MCP_SERVER}__${name}`;

const groups = new Map<NexToolGroup, readonly NexTool[]>();

export function registerNexTools(group: NexToolGroup, tools: readonly NexTool[]): void {
  groups.set(group, tools);
}

export function nexToolsFor(context: NexToolContext): NexTool[] {
  return [...groups.values()]
    .flat()
    .filter((tool) => (tool.available ? tool.available(context) : true));
}

export function findNexTool(name: string, context: NexToolContext): NexTool | null {
  return nexToolsFor(context).find((tool) => tool.name === name) ?? null;
}

export function nexToolContext(sessionId: string): NexToolContext | null {
  const place = sessionPlace(sessionId);
  return place ? { sessionId, ...place } : null;
}
