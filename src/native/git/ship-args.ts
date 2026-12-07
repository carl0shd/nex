export interface UnpushedCount {
  commits: number;
  onOrigin: boolean;
}

export type PushResult = { ok: true } | { ok: false; message: string };

export type PullRequestResult =
  | { ok: true; url: string; existed: boolean }
  | { ok: false; message: string };

const UNSAFE_REF = /(^[-./])|\.\.|[\s~^:?*[\\]|@\{|\/\/|\.lock$|[./]$/;
const MAX_REF_LENGTH = 250;

const hasControlCharacter = (name: string) =>
  [...name].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f);

export function isSafeRef(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= MAX_REF_LENGTH &&
    !UNSAFE_REF.test(name) &&
    !hasControlCharacter(name)
  );
}

export function unpushedRefs(branch: string, baseBranch: string): string[] {
  const own = isSafeRef(branch) ? [`origin/${branch}`] : [];
  const base = isSafeRef(baseBranch) ? [`origin/${baseBranch}`, baseBranch] : [];
  return [...own, "@{upstream}", ...base];
}

export const aheadArgs = (ref: string) => ["rev-list", "--count", `${ref}..HEAD`];

export const pushArgs = (branch: string) => ["push", "--set-upstream", "origin", branch];

export function parseCount(output: string): number | null {
  const trimmed = output.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

const PUSH_ERRORS: [RegExp, string][] = [
  [
    /rejected|non-fast-forward|fetch first/i,
    "The branch on the remote has changes you don’t have yet",
  ],
  [/could not read username|authentication failed|permission denied/i, "Git couldn’t sign in"],
  [/could not resolve host|unable to access|timed out/i, "Couldn’t reach the remote"],
  [/does not appear to be a git repository|no such remote/i, "This project has no remote"],
];

export function pushFailure(stderr: string): string {
  for (const [pattern, message] of PUSH_ERRORS) if (pattern.test(stderr)) return message;
  const line = stderr
    .split("\n")
    .map((item) => item.replace(/^(error|fatal):\s*/i, "").trim())
    .find(Boolean);
  return line ? line.slice(0, 200) : "Couldn’t push the branch";
}

const baseName = (baseBranch: string) => baseBranch.replace(/^origin\//, "");

export function pullRequestArgs(branch: string, baseBranch: string): string[] {
  const base = baseName(baseBranch);
  return [
    "pr",
    "create",
    "--fill",
    "--head",
    branch,
    ...(base && isSafeRef(base) && base !== branch ? ["--base", base] : []),
  ];
}

const PULL_URL = /https:\/\/\S+\/pull\/\d+/;

export const pullRequestUrl = (output: string) => PULL_URL.exec(output)?.[0] ?? null;

const PR_ERRORS: [RegExp, string][] = [
  [/not logged in|gh auth login|authentication/i, "GitHub CLI isn’t signed in on your Mac"],
  [
    /no commits between|must first push|has no commits/i,
    "This branch has no commits to open a pull request with",
  ],
  [
    /could not resolve to a repository|not a github repository|none of the git remotes/i,
    "This project isn’t on GitHub",
  ],
];

export function pullRequestFailure(stderr: string): string {
  for (const [pattern, message] of PR_ERRORS) if (pattern.test(stderr)) return message;
  const line = stderr
    .split("\n")
    .map((item) => item.replace(/^(error|fatal|x)\s*:?\s*/i, "").trim())
    .find(Boolean);
  return line ? line.slice(0, 200) : "Couldn’t open the pull request";
}
