import { clipTitle, firstSentence, ruleSlug, withPrefix } from "@native/chats/refine-title-parse";

export const taskSlug = (message: string): string => ruleSlug(message);

export function uniqueSlug(slug: string, taken: ReadonlySet<string>): string {
  if (!taken.has(slug)) return slug;
  let suffix = 2;
  while (taken.has(`${slug}-${suffix}`)) suffix++;
  return `${slug}-${suffix}`;
}

export const withBranchPrefix = (slug: string, prefix: string): string => withPrefix(slug, prefix);

export function taskBranchName(message: string, prefix = "feat"): string {
  return withBranchPrefix(taskSlug(message), prefix);
}

export const taskTitle = (message: string): string => clipTitle(firstSentence(message));
