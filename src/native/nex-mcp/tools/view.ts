import { stat } from "fs/promises";
import { resolve } from "path";
import { getWorktreeDiff } from "@native/git/git";
import { stringArg } from "@native/nex-mcp/args";
import { sendNexCommand } from "@native/nex-mcp/broadcast";
import type { NexTool } from "@native/nex-mcp/registry";
import { VIEW_NAMES, pathInside, patchTouches, viewsFor } from "@native/nex-mcp/tool-paths";
import type { NexView } from "@native/nex-mcp/types";

const ALL_VIEWS = Object.keys(VIEW_NAMES);

const isFile = async (path: string) => (await stat(path).catch(() => null))?.isFile() === true;

const show: NexTool = {
  name: "show",
  description:
    "Show the user a panel of this conversation in Nex: agent (the conversation), changes (the diff once it works on a branch), browser, shell or notes.",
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
      return {
        text: `This conversation has no ${view} panel. Pick one of: ${views.join(", ")}.`,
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
    "Show the user the diff of one changed file in Changes, next to this conversation. It only works on a branch and only for files with changes; Nex has no viewer for other files, so show what matters from them in your reply instead.",
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "Relative to your working folder, or absolute." },
      line: { type: "integer", description: "A line to bring into view." },
    },
    required: ["path"],
    additionalProperties: false,
  },
  handler: async (input, { session, sessionId }) => {
    const folder = session.worktreePath;
    const asked = stringArg(input, "path");
    if (session.kind !== "worktree") {
      const absolute = resolve(folder, asked);
      return {
        text: (await isFile(absolute))
          ? `Nex can only show changed files on a branch, so it can't open ${absolute}. Show what matters from it in your reply instead.`
          : `There is no file ${absolute}.`,
        isError: true,
      };
    }
    const path = pathInside(folder, asked);
    if (!path) return { text: `Give a path inside your working folder, ${folder}.`, isError: true };
    const line = typeof input.line === "number" ? Math.max(1, Math.round(input.line)) : undefined;
    const patch = await getWorktreeDiff(folder, { baseBranch: session.baseBranch || undefined });
    if (!patchTouches(patch, path)) {
      return {
        text: `${path} has no changes. On a branch the panel only shows changed files.`,
        isError: true,
      };
    }
    sendNexCommand({ type: "open-file", sessionId, path, line });
    return { text: `Showed ${path} in Changes.` };
  },
};

export const viewTools: readonly NexTool[] = [show, openFile];
