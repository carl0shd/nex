import type { BranchStep } from "@native/db/types";

export function branchStepLabel(step: BranchStep): string {
  switch (step.step) {
    case "naming":
      return "Naming the branch…";
    case "fetch":
      return `Fetching ${step.base}…`;
    case "worktree":
      return `Creating ${step.branch}…`;
    case "submodules":
      return "Checking out submodules…";
    case "files":
      return "Copying files…";
    case "moving":
      return "Moving the conversation…";
  }
}
