import { describe, expect, it } from "vite-plus/test";
import { CREDIT_PATTERN } from "@native/agents/attribution";

describe("CREDIT_PATTERN", () => {
  it("spots a line that credits Claude", () => {
    expect(
      CREDIT_PATTERN.test(
        'git commit -m "fix" -m "Co-Authored-By: Claude <noreply@anthropic.com>"',
      ),
    ).toBe(true);
    expect(CREDIT_PATTERN.test("🤖 Generated with [Claude Code]")).toBe(true);
  });

  it("leaves ordinary commands alone", () => {
    expect(CREDIT_PATTERN.test('git commit -m "fix: claude settings page"')).toBe(false);
    expect(CREDIT_PATTERN.test("pnpm test")).toBe(false);
  });
});
