import { mergeSettings } from "@native/agents/merge-settings";

export const NO_ATTRIBUTION_RULE =
  'Never credit Claude, Anthropic or AI in anything you write to git or GitHub: no Co-Authored-By trailers, no "Generated with Claude Code" lines, no AI mentions in commit messages, pull request titles or bodies, or comments. Commits and pull requests are authored by the user alone.';

const CREDIT =
  'co-authored-by:[^\\\\"]*(claude|anthropic)|noreply@anthropic\\.com|generated with \\[?claude';

export const CREDIT_PATTERN = new RegExp(CREDIT, "i");

export const BLOCK_CREDIT_MESSAGE =
  "Nex blocks crediting Claude in git or GitHub. Remove the Co-Authored-By trailer and any Claude or AI attribution, then run it again.";

export const BLOCK_CREDIT_HOOK = `grep -qiE '${CREDIT}' && { echo '${BLOCK_CREDIT_MESSAGE}' >&2; exit 2; } || exit 0`;

export interface FlagSettingsOptions {
  ultracode: boolean;
  allow?: readonly string[];
  settings?: Record<string, unknown>;
}

export function agentFlagSettings(options: FlagSettingsOptions): Record<string, unknown> {
  const own: Record<string, unknown> = {
    attribution: { commit: "", pr: "" },
    includeCoAuthoredBy: false,
    hooks: {
      PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: BLOCK_CREDIT_HOOK }] }],
    },
    ...(options.ultracode && { ultracode: true }),
    ...(options.allow?.length && { permissions: { allow: [...options.allow] } }),
  };
  return mergeSettings(options.settings ?? {}, own);
}
