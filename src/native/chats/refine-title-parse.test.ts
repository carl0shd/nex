import { describe, expect, it } from "vite-plus/test";
import {
  cleanWords,
  clipTitle,
  conversationDigest,
  firstSentence,
  parseBranchOutput,
  parseRefineOutput,
  refinedBranch,
  ruleSlug,
  slugWords,
} from "@native/chats/refine-title-parse";

describe("firstSentence", () => {
  it("stops at the first sentence end, not at dots inside words", () => {
    expect(
      firstSentence("Look at how @src/tax.ts rounds each line. Then fix it so totals match."),
    ).toBe("Look at how @src/tax.ts rounds each line.");
    expect(firstSentence("Bump Electron to 39.2 now")).toBe("Bump Electron to 39.2 now");
    expect(firstSentence("Why does login fail? It worked yesterday")).toBe("Why does login fail?");
  });

  it("uses the first line that has text", () => {
    expect(firstSentence("\n\n  Fix the sidebar\nmore details here")).toBe("Fix the sidebar");
    expect(firstSentence("")).toBe("");
  });
});

describe("slugWords", () => {
  it("drops English and Spanish stopwords and accents", () => {
    expect(slugWords("Add dark mode to the settings page")).toEqual([
      "add",
      "dark",
      "mode",
      "settings",
    ]);
    expect(slugWords("Añadir página de precios para el checkout")).toEqual([
      "anadir",
      "pagina",
      "precios",
      "checkout",
    ]);
  });

  it("reads a file mention as its name and skips links", () => {
    expect(slugWords("fix @src/lib/tax.ts rounding https://example.com/issue/12")).toEqual([
      "fix",
      "tax",
      "rounding",
    ]);
  });
});

describe("ruleSlug", () => {
  it.each([
    ["Fix login redirect param", "fix-login-redirect-param"],
    ["Rename users to accounts", "rename-users-accounts"],
    ["  Bump Electron to 39.2! ", "bump-electron-39-2"],
    ["Checkout totals in argo are off by a few cents. Look at tax.ts", "checkout-totals-argo-off"],
    ["el sidebar parpadea cuando cambio de workspace", "sidebar-parpadea-cambio-workspace"],
    ["", "new-task"],
    ["!!!", "new-task"],
  ])("%j → %s", (message, slug) => expect(ruleSlug(message)).toBe(slug));
});

describe("clipTitle", () => {
  it("keeps short titles and drops a trailing period", () => {
    expect(clipTitle("Fix the login redirect.")).toBe("Fix the login redirect");
  });

  it("cuts long titles at a word", () => {
    const title = clipTitle(`${"word ".repeat(30)}end`, 40);
    expect(title.length).toBeLessThanOrEqual(40);
    expect(title.endsWith("word…")).toBe(true);
  });
});

const result = (answer: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ type: "result", subtype: "success", result: answer, ...extra });

describe("parseRefineOutput", () => {
  it("reads the title and branch from the result line", () => {
    expect(
      parseRefineOutput(
        result('{"title": "Add dark mode to settings", "branch": "add-dark-mode-settings"}'),
      ),
    ).toEqual({ title: "Add dark mode to settings", branch: "add-dark-mode-settings" });
  });

  it("tolerates a code fence and an array of messages", () => {
    const stdout = JSON.stringify([
      { type: "system", subtype: "init" },
      {
        type: "result",
        result: '```json\n{"title": "Arreglar parpadeo del sidebar", "branch": "fix-sidebar"}\n```',
      },
    ]);
    expect(parseRefineOutput(stdout)).toEqual({
      title: "Arreglar parpadeo del sidebar",
      branch: "fix-sidebar",
    });
  });

  it("gives nothing for errors, bad JSON or empty answers", () => {
    expect(parseRefineOutput("not json")).toBeNull();
    expect(parseRefineOutput(result('{"title":"x"}', { is_error: true }))).toBeNull();
    expect(parseRefineOutput(result("I can't help with that"))).toBeNull();
    expect(parseRefineOutput(result('{"title": "", "branch": ""}'))).toBeNull();
  });

  it("cleans a title onto one line", () => {
    expect(parseRefineOutput(result('{"title": "\\"Fix\\n login.\\"", "branch": "x"}'))).toEqual({
      title: "Fix login",
      branch: "x",
    });
  });
});

describe("refinedBranch", () => {
  it("slugifies the proposal again with the project prefix", () => {
    expect(refinedBranch("fix-checkout-expired-coupon-error", "feat/")).toBe(
      "feat/fix-checkout-expired-coupon",
    );
    expect(refinedBranch("Fix Sidebar Flicker", "")).toBe("fix-sidebar-flicker");
    expect(refinedBranch("!!!", "feat")).toBeNull();
  });
});

describe("cleanWords", () => {
  it("keeps stop words, unlike slugWords", () => {
    expect(cleanWords("Add to Cart button")).toEqual(["add", "to", "cart", "button"]);
  });
});

describe("parseBranchOutput", () => {
  const output = (text: string) => JSON.stringify({ type: "result", result: text });

  it("reads the branch Haiku proposed", () => {
    expect(parseBranchOutput(output('{"branch": "fix-tax-rounding"}'))).toBe("fix-tax-rounding");
    expect(parseBranchOutput(output('```json\n{"branch": " add-login "}\n```'))).toBe("add-login");
  });

  it("gives null for errors and missing branches", () => {
    expect(parseBranchOutput(output('{"title": "x"}'))).toBeNull();
    expect(parseBranchOutput(JSON.stringify({ type: "result", is_error: true }))).toBeNull();
    expect(parseBranchOutput("nope")).toBeNull();
  });
});

describe("conversationDigest", () => {
  const user = (content: unknown) => ({ type: "user", message: { content } });
  const assistant = (text: string) => ({
    type: "assistant",
    message: {
      content: [
        { type: "text", text },
        { type: "tool_use", name: "Read" },
      ],
    },
  });

  it("joins the title and the user and Claude text", () => {
    expect(
      conversationDigest("Tax totals", [
        user("Why are totals off?"),
        assistant("Rounding per line."),
        user([{ type: "tool_result", content: "file" }]),
        { type: "system", message: { content: "skip" } },
      ]),
    ).toBe("Title: Tax totals\n\nUser: Why are totals off?\n\nClaude: Rounding per line.");
  });

  it("keeps only the end of a long conversation", () => {
    const digest = conversationDigest("", [user("a".repeat(50)), user("b".repeat(50))], 60);
    expect(digest.length).toBe(60);
    expect(digest.endsWith("b".repeat(50))).toBe(true);
    expect(conversationDigest("", [])).toBe("");
  });
});
