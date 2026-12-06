import { clipTitle, firstSentence, ruleSlug, withPrefix } from "@native/chats/refine-title-parse";

export const taskSlug = (message: string): string => ruleSlug(message);

export function uniqueSlug(slug: string, taken: ReadonlySet<string>): string {
  if (!taken.has(slug)) return slug;
  let suffix = 2;
  while (taken.has(`${slug}-${suffix}`)) suffix++;
  return `${slug}-${suffix}`;
}

export function takenSlugs(
  prefix: string,
  sessions: readonly { name: string; branch: string }[],
  branches: readonly string[],
): Set<string> {
  const clean = prefix.replace(/\/+$/, "");
  const slugOf = (branch: string) =>
    !clean ? branch : branch.startsWith(`${clean}/`) ? branch.slice(clean.length + 1) : null;
  return new Set([
    ...sessions.map((session) => session.name),
    ...[...sessions.map((session) => session.branch), ...branches].flatMap((branch) => {
      const slug = branch ? slugOf(branch) : null;
      return slug ? [slug] : [];
    }),
  ]);
}

export const withBranchPrefix = (slug: string, prefix: string): string => withPrefix(slug, prefix);

export function taskBranchName(message: string, prefix = "feat"): string {
  return withBranchPrefix(taskSlug(message), prefix);
}

export const taskTitle = (message: string): string => clipTitle(firstSentence(message));
