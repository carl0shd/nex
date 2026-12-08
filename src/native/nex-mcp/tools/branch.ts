import { branchable } from "@native/chats/branchable";
import { startBranch } from "@native/chats/start-branch";
import { branchToolInput } from "@native/nex-mcp/branch-input";
import type { NexTool } from "@native/nex-mcp/registry";

const startBranchTool: NexTool = {
  name: "start_branch",
  description:
    "Move this conversation onto a branch of its own. Call it the moment the work needs a change in the project's code, a commit or a pull request; never for questions, research or files in your own folder. Nex creates a git worktree on a new branch, moves this same conversation into it and asks you to continue there. After it returns, end your turn at once.",
  inputSchema: {
    type: "object",
    properties: {
      branch: {
        type: "string",
        description:
          "Branch name: lowercase kebab-case, 2 to 5 words, from what this conversation is about (fix-tax-rounding). Nex adds the project's prefix when the name doesn't start with it and a number when the name is taken.",
      },
      base: {
        type: "string",
        description: "Branch to start from. Leave out unless the user asked for a specific one.",
      },
      reason: { type: "string", description: "One short line the user sees when Nex asks them." },
    },
    required: ["branch"],
    additionalProperties: false,
  },
  available: ({ session, codeProject }) => branchable(session, codeProject),
  handler: async (input, { sessionId }) => {
    const parsed = branchToolInput(input);
    if (typeof parsed === "string") return { text: parsed, isError: true };
    try {
      return { text: await startBranch(sessionId, { ...parsed, forced: false }) };
    } catch (error) {
      return { text: error instanceof Error ? error.message : String(error), isError: true };
    }
  },
};

export const branchTools: readonly NexTool[] = [startBranchTool];
