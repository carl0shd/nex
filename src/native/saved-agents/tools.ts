import * as projectRepo from "@native/db/repositories/project.repo";
import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import type { Session } from "@native/db/types";
import { agentState } from "@native/agents/agent-runner";
import { pendingPermissions, requestPermission } from "@native/agents/permissions";
import {
  nexToolName,
  registerNexTools,
  type NexTool,
  type NexToolContext,
  type NexToolResult,
} from "@native/nex-mcp/registry";
import { AGENT_COLOR_NAMES, AGENT_ICON_NAMES } from "@native/saved-agents/agent-looks";
import {
  agentNameOf,
  childAnswer,
  launchChild,
  workingChildren,
} from "@native/saved-agents/children";
import {
  AGENT_EFFORTS,
  AGENT_MODES,
  WEEKDAY_NAMES,
  findByName,
  sanitizeDraft,
} from "@native/saved-agents/draft-input";
import { publishAgentDraft } from "@native/saved-agents/events";
import { deliver } from "@native/saved-agents/inbox";
import {
  MAX_CHAIN_DEPTH,
  MAX_RUNNING_CHILDREN,
  chainDepth,
  firstLine,
} from "@native/saved-agents/relay";
import { runSavedAgent } from "@native/saved-agents/run";

const NO_PROJECT = new Set(["", "none", "no project"]);

const json = (value: unknown): NexToolResult => ({ text: JSON.stringify(value, null, 2) });
const failure = (text: string): NexToolResult => ({ text, isError: true });
const tooMany = () =>
  failure(`${MAX_RUNNING_CHILDREN} of your runs are already working. Wait for one to finish.`);
const stringInput = (input: Record<string, unknown>, key: string) =>
  typeof input[key] === "string" ? input[key].trim() : "";

function workspaceAgents(context: NexToolContext) {
  return savedAgentRepo.getByWorkspace(context.workspaceId);
}

function codeProjects(context: NexToolContext) {
  return projectRepo.getByWorkspace(context.workspaceId);
}

async function allowed(context: NexToolContext, tool: string, input: Record<string, unknown>) {
  const answer = await requestPermission({
    sessionId: context.sessionId,
    tool: nexToolName(tool),
    input,
    suggestions: [],
  });
  return answer.behavior === "allow";
}

function childOf(context: NexToolContext, run: string): Session | null {
  const child = run ? sessionRepo.getById(run) : null;
  return child && child.parentId === context.sessionId ? child : null;
}

function runState(session: Session): string {
  if (session.archived) return "closed";
  if (pendingPermissions().some((request) => request.sessionId === session.id)) {
    return "waiting for the user";
  }
  return agentState(session.id) === "running" ? "working" : "idle";
}

const agentsTool: NexTool = {
  name: "agents",
  description:
    "List the saved agents of this workspace: their name, what they do and the project they work in. Use a name with agent_run.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  handler: (_input, context) => {
    const projects = codeProjects(context);
    return json(
      workspaceAgents(context).map((agent) => ({
        name: agent.name,
        about: firstLine(agent.instructions, 200) || null,
        project: projects.find((project) => project.id === agent.projectId)?.name ?? null,
      })),
    );
  },
};

const agentRunTool: NexTool = {
  name: "agent_run",
  description: `Start a saved agent of this workspace as a new chat the user can see, with a first message. It runs in the background: when it ends its turn, its answer is sent to you as a message, so don't wait or poll. Returns its run id for agent_message and agent_status. At most ${MAX_RUNNING_CHILDREN} of your runs work at once, and a run can start runs only ${MAX_CHAIN_DEPTH} levels deep.`,
  inputSchema: {
    type: "object",
    properties: {
      agent: { type: "string", description: "The agent's name, as agents lists it." },
      message: { type: "string", description: "What the agent should do." },
      project: {
        type: "string",
        description:
          "A project of this workspace to work in, or none. Leave it out for the agent's own default.",
      },
    },
    required: ["agent", "message"],
    additionalProperties: false,
  },
  handler: async (input, context) => {
    const agents = workspaceAgents(context);
    const agent = findByName(agents, stringInput(input, "agent"));
    if (!agent) {
      const names = agents.map((item) => item.name).join(", ") || "none yet";
      return failure(`There is no agent by that name in this workspace. Agents: ${names}.`);
    }
    const message = stringInput(input, "message");
    if (!message) return failure("Give the agent a message to start with.");
    const parentOf = (id: string) => sessionRepo.getById(id)?.parentId ?? null;
    if (chainDepth(context.sessionId, parentOf) >= MAX_CHAIN_DEPTH) {
      return failure(`Runs can only start other runs ${MAX_CHAIN_DEPTH} levels deep.`);
    }
    if (workingChildren(context.sessionId) >= MAX_RUNNING_CHILDREN) return tooMany();
    let projectId: string | null | undefined;
    let projectName: string | undefined;
    if (typeof input.project === "string") {
      const wanted = input.project.trim();
      if (NO_PROJECT.has(wanted.toLowerCase())) {
        projectId = null;
        projectName = "none";
      } else {
        const project = findByName(codeProjects(context), wanted);
        if (!project) return failure(`There is no project called ${wanted} in this workspace.`);
        projectId = project.id;
        projectName = project.name;
      }
    }
    const asked = { agent: agent.name, message, ...(projectName && { project: projectName }) };
    return launchChild(context.sessionId, async () => {
      if (!(await allowed(context, "agent_run", asked))) {
        return failure(`The user didn't let you start ${agent.name}.`);
      }
      if (workingChildren(context.sessionId) > MAX_RUNNING_CHILDREN) return tooMany();
      const run = await runSavedAgent({
        agentId: agent.id,
        message,
        projectId,
        parentId: context.sessionId,
        trigger: "manual",
      });
      return json({ run: run.id, agent: agent.name, state: "working" });
    });
  },
};

const agentMessageTool: NexTool = {
  name: "agent_message",
  description:
    "Send a follow-up message to one of your runs. If it is working, the message waits for its turn to end. Its answer comes back to you as a message.",
  inputSchema: {
    type: "object",
    properties: {
      run: { type: "string", description: "The run id agent_run returned." },
      message: { type: "string" },
    },
    required: ["run", "message"],
    additionalProperties: false,
  },
  handler: async (input, context) => {
    const child = childOf(context, stringInput(input, "run"));
    if (!child) return failure("That run isn't one you started.");
    if (child.archived) return failure("The user closed that run.");
    const message = stringInput(input, "message");
    if (!message) return failure("The message is empty.");
    const name = agentNameOf(child);
    if (!(await allowed(context, "agent_message", { agent: name, message }))) {
      return failure(`The user didn't let you message ${name}.`);
    }
    deliver(child.id, message);
    return { text: `Sent to ${name}. Its answer will come back to you as a message.` };
  },
};

const agentStatusTool: NexTool = {
  name: "agent_status",
  description: "Read how one of your runs is doing and the answer of its last turn.",
  inputSchema: {
    type: "object",
    properties: { run: { type: "string", description: "The run id agent_run returned." } },
    required: ["run"],
    additionalProperties: false,
  },
  handler: (input, context) => {
    const child = childOf(context, stringInput(input, "run"));
    if (!child) return failure("That run isn't one you started.");
    const last = childAnswer(child.id);
    return json({
      run: child.id,
      agent: agentNameOf(child),
      title: child.title,
      state: runState(child),
      lastAnswer: last?.answer ?? null,
      lastAnswerAt: last?.at ?? null,
      failed: last?.isError ?? false,
    });
  },
};

const agentDraftTool: NexTool = {
  name: "agent_draft",
  description:
    "Open Nex's New agent dialog filled with a draft for the user to review and save. Nothing is saved until the user does.",
  inputSchema: {
    type: "object",
    properties: {
      name: { type: "string", description: "Short, e.g. Facturación or Support triage." },
      instructions: {
        type: "string",
        description: "What the agent does and how, written to the agent itself.",
      },
      icon: { type: "string", enum: [...AGENT_ICON_NAMES] },
      color: { type: "string", enum: AGENT_COLOR_NAMES },
      model: { type: "string", description: "Leave out for the user's default model." },
      effort: { type: "string", enum: [...AGENT_EFFORTS] },
      mode: {
        type: "string",
        enum: [...AGENT_MODES],
        description: "Permission mode. Leave out for the user's default.",
      },
      connectors: {
        type: "array",
        items: { type: "string" },
        description: "MCP server names the agent may use. Leave out to allow every connector.",
      },
      project: {
        type: "string",
        description: "The project of this workspace it works in by default, or none.",
      },
      schedules: {
        type: "array",
        description: "Times it also runs by itself, each with the message it starts with.",
        items: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["schedule", "interval"] },
            weekdays: {
              type: "array",
              items: { type: "string", enum: [...WEEKDAY_NAMES] },
              description: "For a schedule.",
            },
            time: { type: "string", description: "For a schedule, local 24-hour HH:MM." },
            minutes: { type: "number", description: "For an interval, at least 1." },
            prompt: { type: "string" },
          },
          required: ["kind"],
        },
      },
    },
    required: ["name", "instructions"],
    additionalProperties: false,
  },
  handler: (input, context) => {
    const draft = sanitizeDraft(input, {
      workspaceId: context.workspaceId,
      projects: codeProjects(context),
    });
    publishAgentDraft(draft);
    return {
      text: "The New agent dialog is open with this draft. The user reviews it there and saves it; ask them to look.",
    };
  },
};

export function registerAgentTools(): void {
  registerNexTools("agents", [
    agentsTool,
    agentRunTool,
    agentMessageTool,
    agentStatusTool,
    agentDraftTool,
  ]);
}
