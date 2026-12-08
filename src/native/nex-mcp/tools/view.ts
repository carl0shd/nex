import { stat } from "fs/promises";
import { isAbsolute, join } from "path";
import { filesFolder, wasConversation } from "@native/chats/branchable";
import { listSessionFiles } from "@native/chats/chat-files";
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
    "Show the user a panel of this conversation in Nex: agent (the conversation), changes (the diff once it works on a branch), files (what it made in its own folder), browser, shell or notes.",
  inputSchema: {
    type: "object",
    properties: { view: { type: "string", enum: ALL_VIEWS } },
    required: ["view"],
    additionalProperties: false,
  },
  handler: async (input, { session, sessionId }) => {
    const view = stringArg(input, "view") as NexView;
    const keepsFiles =
      wasConversation(session) && (await listSessionFiles(sessionId).catch(() => [])).length > 0;
    const views = viewsFor(session.kind, keepsFiles);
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
    "Show the user one file in the panel next to this conversation. On a branch it opens the file's diff in Changes (only files with changes), or by its absolute path a file from the folder the conversation used before it branched; otherwise it previews a file from the conversation's own folder.",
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
    const asked = stringArg(input, "path");
    const line = typeof input.line === "number" ? Math.max(1, Math.round(input.line)) : undefined;
    const earlier = session.kind === "chat" ? null : filesFolder(session);
    const earlierPath = earlier && isAbsolute(asked) ? pathInside(earlier, asked) : null;
    if (earlier && earlierPath && (await isFile(join(earlier, earlierPath)))) {
      sendNexCommand({ type: "open-file", sessionId, path: earlierPath, line });
      return { text: `Showed ${earlierPath} in the Files tab.` };
    }
    const path = pathInside(folder, asked);
    if (!path) return { text: `Give a path inside your working folder, ${folder}.`, isError: true };

    if (session.kind === "chat") {
      if (!(await isFile(join(folder, path)))) {
        return {
          text: `There is no file ${path} in this conversation's folder. The Files tab only shows files in ${folder}.`,
          isError: true,
        };
      }
      sendNexCommand({ type: "open-file", sessionId, path, line });
      return { text: `Showed ${path} in the Files tab.` };
    }
    if (session.kind === "folder") {
      return {
        text: "This conversation's folder isn't a git repository, so Nex has no changes to show.",
        isError: true,
      };
    }
    const patch = await getWorktreeDiff(folder, { baseBranch: session.baseBranch || undefined });
    if (!patchTouches(patch, path)) {
      return {
        text: `${path} has no changes. On a branch the panel only shows changed files.`,
        isError: true,
      };
    }
    sendNexCommand({ type: "open-file", sessionId, path, line, diff: true });
    return { text: `Showed ${path} in Changes.` };
  },
};

export const viewTools: readonly NexTool[] = [show, openFile];
