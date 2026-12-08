import { describe, expect, it } from "vite-plus/test";
import { branchToolInput } from "@native/nex-mcp/branch-input";

describe("branchToolInput", () => {
  it("needs a branch name", () => {
    expect(typeof branchToolInput({})).toBe("string");
    expect(typeof branchToolInput({ branch: "   " })).toBe("string");
    expect(typeof branchToolInput({ branch: 42 })).toBe("string");
    expect(typeof branchToolInput({ branch: "x".repeat(201) })).toBe("string");
  });

  it("keeps base and reason only when given, on one line", () => {
    expect(branchToolInput({ branch: "fix-tax" })).toEqual({ branch: "fix-tax" });
    expect(
      branchToolInput({ branch: " fix-tax ", base: "develop", reason: "Fix the\nrounding  " }),
    ).toEqual({ branch: "fix-tax", base: "develop", reason: "Fix the rounding" });
  });

  it("refuses a base with spaces and clips a long reason", () => {
    expect(typeof branchToolInput({ branch: "a", base: "my branch" })).toBe("string");
    const parsed = branchToolInput({ branch: "a", reason: "r".repeat(500) });
    expect(typeof parsed !== "string" && parsed.reason?.length).toBe(200);
  });
});
