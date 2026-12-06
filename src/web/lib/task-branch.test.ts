import { describe, expect, it } from "vite-plus/test";
import {
  takenSlugs,
  taskBranchName,
  taskTitle,
  uniqueSlug,
  withBranchPrefix,
} from "@/lib/task-branch";

describe("taskBranchName", () => {
  it.each([
    ["Fix login redirect param", "feat/fix-login-redirect-param"],
    ["Rename users to accounts", "feat/rename-users-accounts"],
    ["Añadir página de precios", "feat/anadir-pagina-precios"],
    ["  Bump Electron to 39.2! ", "feat/bump-electron-39-2"],
    ["Look at how @src/tax.ts rounds. Then fix it.", "feat/look-how-tax-rounds"],
    ["", "feat/new-task"],
  ])("%j → %s", (message, branch) => expect(taskBranchName(message)).toBe(branch));
});

describe("taskTitle", () => {
  it("takes the first sentence of the message", () => {
    expect(taskTitle("Checkout totals are off by a few cents. Look at tax.ts.")).toBe(
      "Checkout totals are off by a few cents",
    );
    expect(taskTitle(`${"long ".repeat(30)}title`).length).toBeLessThanOrEqual(80);
  });
});

describe("withBranchPrefix", () => {
  it("drops trailing slashes and skips an empty prefix", () => {
    expect(withBranchPrefix("fix-login", "feat/")).toBe("feat/fix-login");
    expect(withBranchPrefix("fix-login", "")).toBe("fix-login");
  });
});

describe("uniqueSlug", () => {
  it("adds the first free number", () => {
    expect(uniqueSlug("fix-login", new Set())).toBe("fix-login");
    expect(uniqueSlug("fix-login", new Set(["fix-login", "fix-login-2"]))).toBe("fix-login-3");
  });
});

describe("takenSlugs", () => {
  it("counts task names, renamed task branches and existing branches under the prefix", () => {
    const taken = takenSlugs(
      "feat/",
      [
        { name: "fix-login", branch: "feat/fix-login-redirect" },
        { name: "chat-1234", branch: "" },
      ],
      ["main", "feat/add-pricing", "fix/other"],
    );
    expect([...taken].toSorted()).toEqual([
      "add-pricing",
      "chat-1234",
      "fix-login",
      "fix-login-redirect",
    ]);
  });

  it("takes every branch when the project has no prefix", () => {
    expect([...takenSlugs("", [], ["main", "feat/x"])]).toEqual(["main", "feat/x"]);
  });
});
