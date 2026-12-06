import { serviceLogs } from "@native/environments/compose-engine";
import { environmentsEnabled } from "@native/environments/service";
import {
  pauseTaskEnvironment,
  restartTaskEnvironment,
  startTaskEnvironment,
  taskEnvironments,
} from "@native/environments/task-env";
import type { TaskEnvState } from "@native/environments/types";
import { countArg, sameName, stringArg } from "@native/nex-mcp/args";
import type { NexTool, NexToolContext, NexToolResult } from "@native/nex-mcp/registry";
import { envStatusText, tailText, terminalLines } from "@native/nex-mcp/tool-text";

const LOG_LINES = 100;
const LOG_LINES_MAX = 500;
const ACTIONS = ["start", "pause", "resume", "restart"] as const;

const notChat = ({ session }: NexToolContext) => session.kind !== "chat";

function unavailable({ codeProject, session }: NexToolContext): NexToolResult | null {
  if (!environmentsEnabled()) {
    return { text: "Environments are turned off in Nex's settings.", isError: true };
  }
  if (!codeProject?.environment?.services.length) {
    return { text: "This project has no environment in Nex.", isError: true };
  }
  if (session.envOff) {
    return {
      text: "The environment is turned off for this task. env_control start turns it on.",
    };
  }
  return null;
}

const stateOf = (sessionId: string): TaskEnvState | null =>
  taskEnvironments().find((state) => state.sessionId === sessionId) ?? null;

function findService(state: TaskEnvState | null, name: string) {
  return state?.services.find((service) => sameName(service.name, name)) ?? null;
}

const serviceList = (state: TaskEnvState | null) =>
  state?.services.map((service) => service.name).join(", ") || "none";

const envStatus: NexTool = {
  name: "env_status",
  description:
    "Check this task's environment in Nex (the project's services running in Docker for this task): its status, each service's state and address, and ports used by other apps.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  available: notChat,
  handler: (_input, context) => {
    const blocked = unavailable(context);
    if (blocked) return blocked;
    const state = stateOf(context.sessionId);
    if (!state || state.status === "none") {
      return { text: "The environment hasn't started yet. env_control start starts it." };
    }
    return { text: envStatusText(state) };
  },
};

const envControl: NexTool = {
  name: "env_control",
  description:
    "Start, pause, resume or restart this task's environment, or restart one service of it. Starting returns at once; check progress with env_status.",
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: [...ACTIONS] },
      service: { type: "string", description: "Only for restart: the one service to restart." },
    },
    required: ["action"],
    additionalProperties: false,
  },
  available: notChat,
  handler: async (input, context) => {
    const blocked = unavailable(context);
    if (blocked && blocked.isError) return blocked;
    const { sessionId } = context;
    const action = stringArg(input, "action");
    const current = stateOf(sessionId);
    const idle = !current || current.status === "none" || current.status === "paused";
    if (action === "pause") {
      if (idle) return { text: "The environment isn't running." };
      await pauseTaskEnvironment(sessionId);
      return { text: "Paused the environment." };
    }
    if (action === "start" || action === "resume") {
      const state = startTaskEnvironment(sessionId);
      if (!state) return { text: "This task's environment can't start.", isError: true };
      return {
        text: `${action === "start" ? "Starting" : "Resuming"} the environment.\n${envStatusText(state)}`,
      };
    }
    if (!current || current.status === "none") {
      return { text: "The environment isn't running. env_control start starts it.", isError: true };
    }
    const name = stringArg(input, "service");
    if (!name) {
      await restartTaskEnvironment(sessionId);
      return { text: "Restarting the environment. Check env_status for progress." };
    }
    const service = findService(current, name);
    if (!service) {
      return {
        text: `There is no service ${name}. Services: ${serviceList(current)}.`,
        isError: true,
      };
    }
    await restartTaskEnvironment(sessionId, service.name);
    const after = findService(stateOf(sessionId), service.name);
    const detail = after?.detail ? ` (${after.detail})` : "";
    return { text: `Restarted ${service.name}: ${after?.state ?? "unknown"}${detail}.` };
  },
};

const envLogs: NexTool = {
  name: "env_logs",
  description: "Read the last lines a service of this task's environment printed.",
  inputSchema: {
    type: "object",
    properties: {
      service: { type: "string" },
      tail: { type: "integer", description: `Lines to read, ${LOG_LINES} by default.` },
    },
    required: ["service"],
    additionalProperties: false,
  },
  available: notChat,
  handler: async (input, context) => {
    const blocked = unavailable(context);
    if (blocked) return blocked;
    const state = stateOf(context.sessionId);
    const name = stringArg(input, "service");
    const service = findService(state, name);
    if (!state || !service) {
      return {
        text: `There is no service ${name}. Services: ${serviceList(state)}.`,
        isError: true,
      };
    }
    const tail = countArg(input, "tail", LOG_LINES, LOG_LINES_MAX);
    const lines = terminalLines(await serviceLogs(state.slug, service.name, tail));
    if (lines.length === 0) return { text: `${service.name} printed nothing yet.` };
    return { text: tailText(lines, tail) };
  },
};

export const envTools: readonly NexTool[] = [envStatus, envControl, envLogs];
