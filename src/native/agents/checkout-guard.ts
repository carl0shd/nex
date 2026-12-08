export const FENCED_TOOLS = ["Edit", "Write", "NotebookEdit"] as const;

export const MAIN_CHECKOUT_MESSAGE =
  "This is the project's main checkout. Call start_branch to change it.";

const RULE_UNSAFE = /[()*?[\]{}\\!,"'\n]/;
const ERE_SPECIAL = /[.[\]()*+?^${}|\\]/g;

const shellQuote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;

function fenceHook(path: string): Record<string, unknown> {
  const inJson = JSON.stringify(path).slice(1, -1).replace(ERE_SPECIAL, "\\$&");
  const pattern = `"(file_path|notebook_path)"[[:space:]]*:[[:space:]]*"${inJson}/`;
  const command = `grep -qE ${shellQuote(pattern)} && { echo ${shellQuote(MAIN_CHECKOUT_MESSAGE)} >&2; exit 2; } || exit 0`;
  return {
    hooks: {
      PreToolUse: [
        { matcher: "Edit|Write|MultiEdit|NotebookEdit", hooks: [{ type: "command", command }] },
      ],
    },
  };
}

export function mainCheckoutFence(path: string): Record<string, unknown> {
  const folder = path.replace(/\/+$/, "");
  if (!folder.startsWith("/") || folder === "") return {};
  if (RULE_UNSAFE.test(folder)) return fenceHook(folder);
  return { permissions: { deny: FENCED_TOOLS.map((tool) => `${tool}(/${folder}/**)`) } };
}
