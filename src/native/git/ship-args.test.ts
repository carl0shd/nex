import { describe, expect, it } from "vite-plus/test";
import {
  aheadArgs,
  isSafeRef,
  parseCount,
  pullRequestArgs,
  pullRequestFailure,
  pullRequestUrl,
  pushArgs,
  pushFailure,
  unpushedRefs,
} from "./ship-args";

describe("ship args", () => {
  it("pushes the task's branch and tracks it", () => {
    expect(pushArgs("nex/apple-pay")).toEqual([
      "push",
      "--set-upstream",
      "origin",
      "nex/apple-pay",
    ]);
  });

  it("counts from the branch on origin, then the upstream, then the base branch", () => {
    expect(unpushedRefs("apple-pay", "main")).toEqual([
      "origin/apple-pay",
      "@{upstream}",
      "origin/main",
      "main",
    ]);
    expect(unpushedRefs("apple-pay", "")).toEqual(["origin/apple-pay", "@{upstream}"]);
    expect(aheadArgs("origin/main")).toEqual(["rev-list", "--count", "origin/main..HEAD"]);
  });

  it("never lets a branch name pass as an option or a range", () => {
    expect(isSafeRef("nex/apple-pay")).toBe(true);
    expect(isSafeRef("release-2.3")).toBe(true);
    expect(isSafeRef("")).toBe(false);
    expect(isSafeRef("--force")).toBe(false);
    expect(isSafeRef("-f")).toBe(false);
    expect(isSafeRef("main..HEAD")).toBe(false);
    expect(isSafeRef("a b")).toBe(false);
    expect(isSafeRef("x@{1}")).toBe(false);
    expect(isSafeRef("x:y")).toBe(false);
    expect(isSafeRef("x.lock")).toBe(false);
    expect(unpushedRefs("--all", "-x")).toEqual(["@{upstream}"]);
  });

  it("reads a count only when git printed one", () => {
    expect(parseCount("3\n")).toBe(3);
    expect(parseCount("")).toBeNull();
    expect(parseCount("fatal: bad revision")).toBeNull();
  });

  it("explains a failed push in a line", () => {
    expect(pushFailure("! [rejected] x -> x (fetch first)")).toBe(
      "The branch on the remote has changes you don’t have yet",
    );
    expect(pushFailure("fatal: could not read Username for 'https://github.com'")).toBe(
      "Git couldn’t sign in",
    );
    expect(pushFailure("fatal: something odd\nmore")).toBe("something odd");
    expect(pushFailure("")).toBe("Couldn’t push the branch");
  });

  it("opens a pull request from the task's branch into its base", () => {
    expect(pullRequestArgs("nex/apple-pay", "main")).toEqual([
      "pr",
      "create",
      "--fill",
      "--head",
      "nex/apple-pay",
      "--base",
      "main",
    ]);
    expect(pullRequestArgs("apple-pay", "origin/develop")).toContain("develop");
    expect(pullRequestArgs("apple-pay", "")).not.toContain("--base");
    expect(pullRequestArgs("apple-pay", "--force")).not.toContain("--force");
  });

  it("finds the pull request's address, also when it already exists", () => {
    expect(pullRequestUrl("https://github.com/acme/shop/pull/42\n")).toBe(
      "https://github.com/acme/shop/pull/42",
    );
    expect(
      pullRequestUrl(
        'a pull request for branch "apple-pay" into branch "main" already exists:\nhttps://github.com/acme/shop/pull/7',
      ),
    ).toBe("https://github.com/acme/shop/pull/7");
    expect(pullRequestUrl("Creating pull request")).toBeNull();
  });

  it("says why a pull request couldn't open", () => {
    expect(pullRequestFailure("To get started with GitHub CLI, please run:  gh auth login")).toBe(
      "GitHub CLI isn’t signed in on your Mac",
    );
    expect(pullRequestFailure("pull request create failed: No commits between main and x")).toBe(
      "This branch has no commits to open a pull request with",
    );
    expect(pullRequestFailure("")).toBe("Couldn’t open the pull request");
  });
});
