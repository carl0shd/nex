import { clipTitle, firstSentence, ruleSlug, withPrefix } from "@native/chats/refine-title-parse";

export function taskBranchName(message: string, prefix = "feat"): string {
  return withPrefix(ruleSlug(message), prefix);
}

export const taskTitle = (message: string): string => clipTitle(firstSentence(message));
