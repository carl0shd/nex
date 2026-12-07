import type { StartWorkStep } from "@native/db/types";

export function startWorkStepLabel(step: StartWorkStep): string {
  switch (step.step) {
    case "fetch":
      return `Getting the latest ${step.base}`;
    case "worktree":
      return `Creating ${step.branch}`;
    case "submodules":
      return "Checking out submodules";
    case "files":
      return "Copying setup and env files";
  }
}
