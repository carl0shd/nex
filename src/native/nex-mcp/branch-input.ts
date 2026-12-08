import { stringArg } from "@native/nex-mcp/args";

export interface BranchToolInput {
  branch: string;
  base?: string;
  reason?: string;
}

const REASON_MAX = 200;
const NAME_MAX = 200;

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

export function branchToolInput(input: Record<string, unknown>): BranchToolInput | string {
  const branch = oneLine(stringArg(input, "branch"));
  if (!branch)
    return "Give the branch a name: lowercase kebab-case, from what this conversation is about.";
  if (branch.length > NAME_MAX) return "That branch name is too long. Use 2 to 5 words.";
  const base = oneLine(stringArg(input, "base"));
  if (/\s/.test(base)) return `There is no branch ${base}.`;
  const reason = oneLine(stringArg(input, "reason")).slice(0, REASON_MAX);
  return { branch, ...(base && { base }), ...(reason && { reason }) };
}
