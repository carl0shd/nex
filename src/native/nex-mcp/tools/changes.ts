import { getWorktreeDiff, isGitRepo } from "@native/git/git";
import { stringArg } from "@native/nex-mcp/args";
import { changesText, diffText, parsePatch, type ChangedFile } from "@native/nex-mcp/changes-text";
import type { NexTool, NexToolContext, NexToolResult } from "@native/nex-mcp/registry";

const NOT_A_REPO: NexToolResult = {
  text: "This task's folder isn't a git repository, so there are no changes to read.",
  isError: true,
};

const notChat = ({ session }: NexToolContext) => session.kind !== "chat";

async function changedFiles({ session }: NexToolContext): Promise<ChangedFile[] | null> {
  if (!(await isGitRepo(session.worktreePath))) return null;
  const patch = await getWorktreeDiff(session.worktreePath, {
    baseBranch: session.baseBranch || undefined,
  });
  return parsePatch(patch);
}

const sameFile = (file: ChangedFile, path: string) =>
  file.path === path || file.from === path || file.path.endsWith(`/${path}`);

const listChanges: NexTool = {
  name: "changes",
  description:
    "List the files this task changed, as Nex's Changes panel shows them: everything not pushed yet, from where the branch left its base (or what's already pushed) through commits, staged, unstaged and new files, with added and removed lines.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  available: notChat,
  handler: async (_input, context) => {
    const files = await changedFiles(context);
    return files ? { text: changesText(files) } : NOT_A_REPO;
  },
};

const readDiff: NexTool = {
  name: "changes_diff",
  description:
    "Read the diff of this task's changes as the user reviews it in Nex: one file with path, or every file. Use it to review your work before saying it's done or to answer questions about what changed.",
  inputSchema: {
    type: "object",
    properties: { path: { type: "string", description: "Relative to the task's folder." } },
    additionalProperties: false,
  },
  available: notChat,
  handler: async (input, context) => {
    const files = await changedFiles(context);
    if (!files) return NOT_A_REPO;
    if (files.length === 0) return { text: changesText(files) };
    const path = stringArg(input, "path").replace(/^\.\//, "");
    if (!path) return { text: diffText(files) };
    const picked = files.filter((file) => sameFile(file, path));
    if (picked.length > 0) return { text: diffText(picked) };
    return {
      text: `${path} has no changes. Changed: ${files.map((file) => file.path).join(", ")}.`,
      isError: true,
    };
  },
};

export const changeTools: readonly NexTool[] = [listChanges, readDiff];
