import { AsyncLocalStorage } from "async_hooks";
import { existsSync } from "fs";
import type { JobTier } from "@native/jobs/job-plan";

const TASKPOLICY = "/usr/sbin/taskpolicy";
const scope = new AsyncLocalStorage<JobTier>();
let taskpolicy: boolean | null = null;

export const withinJob = <T>(tier: JobTier, run: () => T): T => scope.run(tier, run);

export const outsideJobs = <T>(run: () => T): T => scope.exit(run);

const inBackgroundJob = () => {
  const tier = scope.getStore();
  return tier === "background" || tier === "hidden";
};

// `taskpolicy -b` execs the command in place at PRIO_DARWIN_BG (efficiency cores, throttled I/O),
// so kill and exit codes still reach it; its children inherit the policy.
export function lowPriority(command: string, args: readonly string[]): [string, string[]] {
  if (!inBackgroundJob() || process.platform !== "darwin") return [command, [...args]];
  taskpolicy ??= existsSync(TASKPOLICY);
  return taskpolicy ? [TASKPOLICY, ["-b", command, ...args]] : [command, [...args]];
}
