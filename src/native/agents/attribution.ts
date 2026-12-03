export const NO_ATTRIBUTION_RULE =
  'Never credit Claude, Anthropic or AI in anything you write to git or GitHub: no Co-Authored-By trailers, no "Generated with Claude Code" lines, no AI mentions in commit messages, pull request titles or bodies, or comments. Commits and pull requests are authored by the user alone.';

const CREDIT =
  'co-authored-by:[^\\\\"]*(claude|anthropic)|noreply@anthropic\\.com|generated with \\[?claude';

export const BLOCK_CREDIT_HOOK = `grep -qiE '${CREDIT}' && { echo 'Nex blocks crediting Claude in git or GitHub. Remove the Co-Authored-By trailer and any Claude or AI attribution, then run it again.' >&2; exit 2; } || exit 0`;

export function agentFlagSettings(ultracode: boolean): Record<string, unknown> {
  return {
    attribution: { commit: "", pr: "" },
    includeCoAuthoredBy: false,
    hooks: {
      PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: BLOCK_CREDIT_HOOK }] }],
    },
    ...(ultracode && { ultracode: true }),
  };
}

export const withAttributionRule = (note: string | null) =>
  note ? `${NO_ATTRIBUTION_RULE}\n\n${note}` : NO_ATTRIBUTION_RULE;
