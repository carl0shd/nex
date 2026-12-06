import * as savedAgentRepo from "@native/db/repositories/saved-agent.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import { publishSession } from "@native/chats/session-events";
import { stringArg } from "@native/nex-mcp/args";
import type { NexTool } from "@native/nex-mcp/registry";
import { cleanTitle, taskInfoText } from "@native/nex-mcp/tool-text";

const taskInfo: NexTool = {
  name: "task_info",
  description:
    "Read this conversation's details in Nex: title, kind (task or chat), workspace, project, branch and base, working folder, and who started it.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  handler: (_input, { session, codeProject, workspaceId }) => {
    const parent = session.parentId ? sessionRepo.getById(session.parentId) : null;
    const agent = session.savedAgentId ? savedAgentRepo.getById(session.savedAgentId) : null;
    const automatic =
      session.runTrigger === "schedule" || session.runTrigger === "interval"
        ? `${session.runTrigger === "schedule" ? "on a schedule" : "on an interval"}${session.runLate ? ", late" : ""}`
        : null;
    return {
      text: taskInfoText({
        title: session.title,
        kind: session.kind,
        workspace: workspaceRepo.getById(workspaceId)?.name ?? null,
        project: codeProject ? { name: codeProject.name, path: codeProject.path } : null,
        branch: session.branch,
        baseBranch: session.baseBranch,
        folder: session.worktreePath,
        parent: parent ? `another conversation, "${parent.title || parent.name}"` : null,
        agent: agent?.name ?? null,
        automatic,
      }),
    };
  },
};

const setTitle: NexTool = {
  name: "set_title",
  description:
    "Rename this conversation in Nex, for example once its goal is clearer. Short, in sentence case, in the user's language.",
  inputSchema: {
    type: "object",
    properties: { title: { type: "string" } },
    required: ["title"],
    additionalProperties: false,
  },
  handler: (input, { session, sessionId }) => {
    const title = cleanTitle(stringArg(input, "title"));
    if (!title) return { text: "The title can't be empty.", isError: true };
    sessionRepo.update(sessionId, { title });
    publishSession(sessionId);
    return { text: `Renamed this ${session.kind === "chat" ? "chat" : "task"} to "${title}".` };
  },
};

export const taskTools: readonly NexTool[] = [taskInfo, setTitle];
