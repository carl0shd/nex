import { stat } from "fs/promises";
import { join } from "path";
import { getWorktreeDiff } from "@native/git/git";
import { stringArg } from "@native/nex-mcp/args";
import { sendNexCommand } from "@native/nex-mcp/broadcast";
import type { NexTool } from "@native/nex-mcp/registry";
import { VIEW_NAMES, pathInside, patchTouches, viewsFor } from "@native/nex-mcp/tool-paths";
import type { NexView } from "@native/nex-mcp/types";

const ALL_VIEWS = Object.keys(VIEW_NAMES);

const show: NexTool = {
  name: "show",
  description:
    "Show the user a panel of this conversation in Nex: agent (the conversation), changes (a task's diff), files (what a chat made in its folder), browser, shell or notes.",
  inputSchema: {
    type: "object",
    properties: { view: { type: "string", enum: ALL_VIEWS } },
    required: ["view"],
    additionalProperties: false,
  },
  handler: (input, { session, sessionId }) => {
    const view = stringArg(input, "view") as NexView;
    const views = viewsFor(session.kind);
    if (!views.includes(view)) {
      const kind = session.kind === "chat" ? "chat" : "task";
      return {
        text: `A ${kind} has no ${view} panel. Pick one of: ${views.join(", ")}.`,
        isError: true,
      };
    }
    sendNexCommand({ type: "show", sessionId, view });
    return {
      text:
        view === "agent" ? "Showed the conversation." : `Showed ${VIEW_NAMES[view]} in the panel.`,
    };
  },
};

const openFile: NexTool = {
  name: "open_file",
  description:
    "Show the user one file in the panel next to this conversation. In a task it opens the file's diff in Changes (only files with changes); in a chat it previews a file from the chat's folder.",
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "Relative to your working folder, or absolute." },
      line: { type: "integer", description: "A line to bring into view." },
      diff: { type: "boolean", description: "Show the diff rather than the file." },
    },
    required: ["path"],
    additionalProperties: false,
  },
  handler: async (input, { session, sessionId }) => {
    const folder = session.worktreePath;
    const path = pathInside(folder, stringArg(input, "path"));
    if (!path) return { text: `Give a path inside your working folder, ${folder}.`, isError: true };
    const line = typeof input.line === "number" ? Math.max(1, Math.round(input.line)) : undefined;

    if (session.kind === "chat") {
      const file = await stat(join(folder, path)).catch(() => null);
      if (!file?.isFile()) {
        return {
          text: `There is no file ${path} in this chat's folder. The Files tab only shows files in ${folder}.`,
          isError: true,
        };
      }
      sendNexCommand({ type: "open-file", sessionId, path, line });
      return { text: `Showed ${path} in the Files tab.` };
    }
    if (session.kind === "folder") {
      return {
        text: "This task's folder isn't a git repository, so Nex has no changes to show.",
        isError: true,
      };
    }
    const patch = await getWorktreeDiff(folder, { baseBranch: session.baseBranch || undefined });
    if (!patchTouches(patch, path)) {
      return {
        text: `${path} has no changes. In a task the panel only shows changed files.`,
        isError: true,
      };
    }
    sendNexCommand({ type: "open-file", sessionId, path, line, diff: true });
    return { text: `Showed ${path} in Changes.` };
  },
};

export const viewTools: readonly NexTool[] = [show, openFile];
