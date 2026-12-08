import { describe, expect, it } from "vite-plus/test";
import { branchStepLabel } from "@/lib/start-work-step";

describe("branchStepLabel", () => {
  it("names every step of moving to a branch", () => {
    expect(branchStepLabel({ step: "naming" })).toBe("Naming the branch…");
    expect(branchStepLabel({ step: "fetch", base: "main" })).toBe("Fetching main…");
    expect(branchStepLabel({ step: "worktree", branch: "feat/fix-tax" })).toBe(
      "Creating feat/fix-tax…",
    );
    expect(branchStepLabel({ step: "submodules" })).toBe("Checking out submodules…");
    expect(branchStepLabel({ step: "files" })).toBe("Copying files…");
    expect(branchStepLabel({ step: "moving" })).toBe("Moving the conversation…");
  });
});
