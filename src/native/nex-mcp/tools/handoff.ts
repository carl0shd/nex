import * as projectRepo from "@native/db/repositories/project.repo";
import type { Project } from "@native/db/types";
import { requestPermission } from "@native/agents/permissions";
import { HANDOFF_TITLE, chatToTask } from "@native/chats/handoff";
import { sameName, stringArg } from "@native/nex-mcp/args";
import { nexToolName, type NexTool, type NexToolContext } from "@native/nex-mcp/registry";
import { cleanTitle } from "@native/nex-mcp/tool-text";

function pickProject(context: NexToolContext, wanted: string): Project | string {
  const projects = projectRepo.getByWorkspace(context.workspaceId);
  const names = projects.map((project) => project.name).join(", ") || "none";
  if (!wanted) {
    return context.codeProject ?? `This chat has no project. Name one of: ${names}.`;
  }
  const found = projects.find((project) => project.id === wanted || sameName(project.name, wanted));
  return found ?? `There is no project ${wanted} in this workspace. Projects: ${names}.`;
}

const handoff: NexTool = {
  name: "handoff",
  description:
    "Hand this chat off to a new task: Nex creates a task with its own git worktree in a project, the task continues this conversation, and the chat stays open. The user confirms first. Pass message to tell the task what to do first.",
  inputSchema: {
    type: "object",
    properties: {
      title: { type: "string", description: "The task's title. Defaults to this chat's title." },
      project: {
        type: "string",
        description: "Project name. Required when the chat has no project.",
      },
      message: { type: "string", description: "The task's first message." },
    },
    additionalProperties: false,
  },
  available: ({ session }) => session.kind === "chat",
  handler: async (input, context) => {
    const project = pickProject(context, stringArg(input, "project"));
    if (typeof project === "string") return { text: project, isError: true };
    const title = cleanTitle(stringArg(input, "title")) || context.session.title || HANDOFF_TITLE;
    const message = stringArg(input, "message");
    const answer = await requestPermission({
      sessionId: context.sessionId,
      tool: nexToolName("handoff"),
      input: { title, project: project.name, ...(message && { message }) },
      suggestions: [],
    });
    if (answer.behavior !== "allow") {
      const said = answer.message ? ` and said: ${answer.message}` : "";
      return { text: `The user denied the handoff${said}.`, isError: true };
    }
    const task = await chatToTask(context.sessionId, {
      title,
      projectId: project.id,
      message: message || undefined,
    });
    return {
      text: `Started the task "${task.title || task.name}" in ${project.name}, on the branch ${task.branch || "(none: the project isn't a git repository)"}. It continues this conversation in ${task.worktreePath}${message ? " and got your message" : ""}. This chat stays open.`,
    };
  },
};

export const handoffTools: readonly NexTool[] = [handoff];
