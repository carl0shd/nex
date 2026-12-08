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
    return context.codeProject ?? `This conversation has no project. Name one of: ${names}.`;
  }
  const found = projects.find((project) => project.id === wanted || sameName(project.name, wanted));
  return found ?? `There is no project ${wanted} in this workspace. Projects: ${names}.`;
}

const handoff: NexTool = {
  name: "handoff",
  description:
    "Continue this conversation in a project: Nex creates a new conversation with its own git worktree in that project, it continues this conversation, and this one stays open. Call it yourself when the work needs code in a project; the user confirms first. Pass message to say what to do first there.",
  inputSchema: {
    type: "object",
    properties: {
      title: {
        type: "string",
        description: "The new conversation's title. Defaults to this one's title.",
      },
      project: {
        type: "string",
        description: "Project name.",
      },
      message: { type: "string", description: "The new conversation's first message." },
    },
    additionalProperties: false,
  },
  available: ({ session, codeProject }) => session.kind === "chat" && !codeProject,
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
      text: `Started "${task.title || task.name}" in ${project.name}, on the branch ${task.branch || "(none: the project isn't a git repository)"}. It continues this conversation in ${task.worktreePath}${message ? " and got your message" : ""}. This conversation stays open.`,
    };
  },
};

export const handoffTools: readonly NexTool[] = [handoff];
