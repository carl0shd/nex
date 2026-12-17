const appleScriptString = (value: string) =>
  `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

const shellQuote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;

export function adminAppleScript(commands: readonly (readonly string[])[]): string {
  const shell = commands.map((command) => command.map(shellQuote).join(" ")).join(" && ");
  return `do shell script ${appleScriptString(shell)} with administrator privileges`;
}

const CANCELLED = /User canceled|\(-128\)/i;

const NS_ERROR = /Error Domain=\S+ Code=-?\d+ "([^"]+)"/;
const LONG_HASH = /\b[0-9a-f]{32,}\b/g;

const MISSING_PATH = /path '(?:.*\/\.worktrees\/[^/]+\/)?([^']+)' does not exist/;

export function friendlyError(raw: string): string {
  if (CANCELLED.test(raw)) return "The password dialog was closed.";
  const missing = MISSING_PATH.exec(raw)?.[1];
  if (missing) return `${missing} isn’t in this task’s files, so it can’t be mounted.`;
  const lines = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const line = lines.find((item) => /^Error:/i.test(item)) ?? lines[lines.length - 1] ?? "";
  const message = (line.match(NS_ERROR)?.[1] ?? line)
    .replace(/^Error:\s*(unknown:\s*)?/i, "")
    .replace(/^"|"$/g, "")
    .replace(LONG_HASH, (hash) => `${hash.slice(0, 8)}…`);
  if (!message) return "Something went wrong. The log has the details.";
  return message.length > 200 ? `${message.slice(0, 197)}…` : message;
}
