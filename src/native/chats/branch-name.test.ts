import { describe, expect, it } from "vite-plus/test";
import {
  branchCandidates,
  branchName,
  branchPlan,
  flatPlan,
  refClash,
  type BranchPlan,
} from "@native/chats/branch-name";

const named = (input: string, prefix = "") => {
  const plan = branchPlan(input, prefix);
  return plan && branchName(plan);
};

const first = (plan: BranchPlan, count: number) => {
  const names: string[] = [];
  for (const candidate of branchCandidates(plan)) {
    names.push(candidate.branch);
    if (names.length === count) break;
  }
  return names;
};

describe("branchPlan", () => {
  it("cleans the name into kebab-case", () => {
    expect(named("Fix Tax Rounding")).toEqual({
      branch: "fix-tax-rounding",
      name: "fix-tax-rounding",
    });
    expect(named("  Añadir  botón_de pago! ")).toEqual({
      branch: "anadir-boton-de-pago",
      name: "anadir-boton-de-pago",
    });
  });

  it("adds the project's prefix when it is missing", () => {
    expect(named("fix-login", "carlos")).toEqual({
      branch: "carlos/fix-login",
      name: "fix-login",
    });
    expect(named("fix-login", "carlos/")).toEqual({
      branch: "carlos/fix-login",
      name: "fix-login",
    });
  });

  it("doesn't add the prefix twice", () => {
    expect(named("carlos/fix-login", "carlos")).toEqual({
      branch: "carlos/fix-login",
      name: "fix-login",
    });
    expect(named("Carlos/fix-login", "carlos")).toEqual({
      branch: "carlos/fix-login",
      name: "fix-login",
    });
  });

  it("keeps up to two segments after a prefix with slashes", () => {
    expect(named("fix/login", "carlos")).toEqual({
      branch: "carlos/fix/login",
      name: "fix-login",
    });
    expect(named("team/carlos/fix/login", "team/carlos")).toEqual({
      branch: "team/carlos/fix/login",
      name: "fix-login",
    });
    expect(named("feat/api/login/form")).toEqual({
      branch: "feat/api-login-form",
      name: "feat-api-login-form",
    });
  });

  it("drops empty segments and refuses a name with no letters", () => {
    expect(named("/fix//login/")).toEqual({ branch: "fix/login", name: "fix-login" });
    expect(branchPlan("!!!", "carlos")).toBeNull();
    expect(branchPlan("", "")).toBeNull();
    expect(branchPlan("carlos", "carlos")).toEqual({ prefix: "carlos", segments: ["carlos"] });
  });

  it("caps the name at 60 characters on a word edge", () => {
    const plan = branchPlan("a".repeat(30) + " " + "b".repeat(40), "");
    expect(plan && branchName(plan).branch.length).toBeLessThanOrEqual(60);
    expect(plan && branchName(plan).branch.endsWith("-")).toBe(false);
  });
});

describe("branchCandidates", () => {
  it("numbers the last segment and maps the name", () => {
    const plan = branchPlan("fix/login", "carlos") as BranchPlan;
    expect(first(plan, 3)).toEqual([
      "carlos/fix/login",
      "carlos/fix/login-2",
      "carlos/fix/login-3",
    ]);
    const third = [...first(plan, 3)].length && [...branchCandidates(plan)][2];
    expect(third).toEqual({ branch: "carlos/fix/login-3", name: "fix-login-3" });
  });

  it("falls back to one segment after the numbered ones", () => {
    const plan = branchPlan("fix/login", "") as BranchPlan;
    const all = [...branchCandidates(plan)].map((candidate) => candidate.branch);
    expect(all).toContain("fix-login");
    expect(all.indexOf("fix-login")).toBeGreaterThan(all.indexOf("fix/login-20"));
    expect(new Set(all).size).toBe(all.length);
    expect(flatPlan(plan).segments).toEqual(["fix-login"]);
  });

  it("keeps numbered names within 60 characters", () => {
    const plan = branchPlan("x".repeat(60), "") as BranchPlan;
    for (const candidate of first(plan, 12)) expect(candidate.length).toBeLessThanOrEqual(60);
    expect(first(plan, 2)[1].endsWith("-2")).toBe(true);
  });
});

describe("refClash", () => {
  const refs = new Set(["main", "fix", "feat/login", "carlos/old"]);

  it("takes the same branch and the git ref folder clashes", () => {
    expect(refClash("main", refs)).toBe(true);
    expect(refClash("fix/login", refs)).toBe(true);
    expect(refClash("feat", refs)).toBe(true);
    expect(refClash("carlos/fix-login", refs)).toBe(false);
    expect(refClash("feat/signup", refs)).toBe(false);
  });
});
