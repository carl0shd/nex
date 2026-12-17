import {
  pauseTaskEnvironment,
  restartTaskEnvironment,
  startTaskEnvironment,
  taskEnvironments,
} from "@native/environments/task-env";
import type { TaskEnvState } from "@native/environments/types";
import { sameName, stringArg } from "@native/nex-mcp/args";
import type { NexTool, NexToolContext } from "@native/nex-mcp/registry";
import { envStatusText } from "@native/nex-mcp/tool-text";

const ACTIONS = ["pause", "resume", "restart"] as const;
const NOTHING_RUNS =
  "Nothing runs from this worktree yet. Start the app yourself (docker compose or a dev server) and Nex picks it up.";

const onBranch = ({ session }: NexToolContext) => session.kind === "worktree";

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
    "See what Nex finds running from this task's worktree (Docker Compose containers and dev servers): its status, each service's state and the address the user opens it at.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  available: onBranch,
  handler: (_input, context) => {
    const state = stateOf(context.sessionId);
    if (!state || state.status === "none") return { text: NOTHING_RUNS };
    return { text: envStatusText(state) };
  },
};

const envControl: NexTool = {
  name: "env_control",
  description:
    "Pause, resume or restart this task's Docker Compose containers, or restart one service. To start them the first time, run docker compose yourself.",
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: [...ACTIONS] },
      service: { type: "string", description: "Only for restart: the one service to restart." },
    },
    required: ["action"],
    additionalProperties: false,
  },
  available: onBranch,
  handler: async (input, context) => {
    const { sessionId } = context;
    const action = stringArg(input, "action");
    const current = stateOf(sessionId);
    if (!current || current.status === "none") return { text: NOTHING_RUNS, isError: true };
    if (action === "pause") {
      await pauseTaskEnvironment(sessionId);
      return { text: "Paused the environment." };
    }
    if (action === "resume") {
      const state = await startTaskEnvironment(sessionId);
      if (!state) return { text: "There are no containers to resume.", isError: true };
      return { text: "Resuming the environment. Check env_status in a few seconds." };
    }
    const name = stringArg(input, "service");
    if (!name) {
      await restartTaskEnvironment(sessionId);
      return { text: "Restarted the environment. Check env_status for its state." };
    }
    const service = findService(current, name);
    if (!service) {
      return {
        text: `There is no service ${name}. Services: ${serviceList(current)}.`,
        isError: true,
      };
    }
    if (service.kind === "process") {
      return {
        text: `${service.name} is a process running from the worktree, not a container. Restart it yourself.`,
        isError: true,
      };
    }
    await restartTaskEnvironment(sessionId, service.name);
    return { text: `Restarted ${service.name}. Check env_status for its state.` };
  },
};

export const envTools: readonly NexTool[] = [envStatus, envControl];
