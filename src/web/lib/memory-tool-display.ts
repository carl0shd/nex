const KIOKU_VERBS =
  "page|brain|namespace|search|handoff|sync|init|setup|doctor|config|update|completion|plugin|hook|help";
const KIOKU_CALL = new RegExp(
  `(?:^|[;&|(\\n])\\s*(?:\\S*\\/)?kioku(?:\\s+(${KIOKU_VERBS})\\b(?:\\s+([a-z-]+))?|\\s+-[\\w-]+|(?=\\s*(?:$|[;&|)\\n])))`,
);
const TITLE = /--title\s+(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+))/;

export interface MemoryAction {
  verb: string;
  runningVerb: string;
  failedVerb: string;
  target: string;
  muted: boolean;
}

const WRITES = new Set([
  "update",
  "supersede",
  "merge",
  "confirm",
  "retire",
  "rename",
  "link",
  "restore",
  "promote",
  "evolve",
  "move",
]);

const action = (
  [verb, runningVerb, failedVerb]: [string, string, string],
  target = "",
  muted = false,
): MemoryAction => ({ verb, runningVerb, failedVerb, target, muted });

function titleOf(command: string): string {
  const match = command.match(TITLE);
  return match ? (match[1] ?? match[2] ?? match[3] ?? "").trim() : "";
}

function searchWords(command: string): string {
  const rest = command.split(/\bsearch\s+/)[1] ?? "";
  const words = rest.split(/\s+--|\s*[|;&<>]/)[0] ?? "";
  return words.replace(/^["']|["']$/g, "").trim();
}

export function memoryCommand(command: string): MemoryAction | null {
  const call = command.match(KIOKU_CALL);
  if (!call) return null;
  const [, group = "", verb = ""] = call;
  const page = group === "page" ? verb : group;
  if (page === "save") {
    return action(
      ["Saved to memory", "Saving to memory", "Couldn't save to memory"],
      titleOf(command),
    );
  }
  if (page === "forget") {
    return action(["Forgot a memory", "Forgetting a memory", "Couldn't forget a memory"]);
  }
  if (WRITES.has(page) || group === "namespace") {
    return action(["Updated memory", "Updating memory", "Couldn't update memory"]);
  }
  if (page === "search") {
    return action(
      ["Searched memory", "Searching memory", "Couldn't search memory"],
      searchWords(command),
      true,
    );
  }
  if (page === "list" || page === "show") {
    return action(["Read memory", "Reading memory", "Couldn't read memory"], "", true);
  }
  return action(["Checked memory", "Checking memory", "Couldn't check memory"], "", true);
}

export const isMemorySkill = (skill: string) => /^kioku(?::|$)/.test(skill.trim());

export const MEMORY_SKILL: MemoryAction = {
  verb: "Loaded memory",
  runningVerb: "Loading memory",
  failedVerb: "Couldn't load memory",
  target: "",
  muted: true,
};
