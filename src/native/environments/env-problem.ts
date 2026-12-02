import type { TaskEnvState } from "./types";

const LOG_LINES = 60;
const MAX_PROBLEMS = 3;

export interface EnvProblem {
  services: string[];
  detail: string;
}

export function envProblems(state: TaskEnvState): EnvProblem[] {
  if (state.status === "down" && state.down) {
    const { service, code, line } = state.down;
    const exit = code === null ? "stopped" : `exited with code ${code}`;
    return [{ services: [service], detail: line ? `${exit}: ${line}` : exit }];
  }
  if (state.status !== "failed") return [];
  const grouped = new Map<string, string[]>();
  for (const service of state.services) {
    if (service.state !== "failed") continue;
    const detail = service.detail ?? "failed";
    grouped.set(detail, [...(grouped.get(detail) ?? []), service.name]);
  }
  const problems = [...grouped].map(([detail, services]) => ({ services, detail }));
  return problems.length > 0 ? problems.slice(0, MAX_PROBLEMS) : [{ services: [], detail: "" }];
}

export const isBuildFailure = (detail: string) => /didn’t build/.test(detail);

export function buildLog(setupLog: string, service: string, limit = LOG_LINES): string[] | null {
  const lines = setupLog.split("\n");
  const failed = lines.findLastIndex((line) => line.startsWith(`Failed: ${service} `));
  if (failed === -1) return null;
  const start = lines.findLastIndex(
    (line, index) => index < failed && line.startsWith("$ ") && / (--)?build( |$)/.test(line),
  );
  if (start === -1) return null;
  return lines.slice(start + 1, failed).slice(-limit);
}

export const lastLines = (text: string, limit = LOG_LINES) =>
  text.trimEnd().split("\n").slice(-limit);

const FIX_REQUEST =
  "Find the cause and fix it in this task's worktree. If the fix is outside the repo (access, credentials, something on my Mac), tell me what to do instead. When you're done, tell me so I can start the environment again.";

export function envProblemMessage(
  state: TaskEnvState,
  problems: readonly EnvProblem[],
  logs: ReadonlyMap<string, readonly string[]>,
): string {
  const headline =
    state.status === "down" && state.down
      ? `The environment of this task is down: ${state.down.service} stopped.`
      : `The environment of this task didn’t start${state.error ? `: ${state.error}` : "."}`;
  const sections = problems
    .filter((problem) => problem.services.length > 0)
    .map((problem) => {
      const log = logs.get(problem.services[0] as string) ?? [];
      const body = log.length > 0 ? `\n\n\`\`\`text\n${log.join("\n")}\n\`\`\`` : "";
      return `**${problem.services.join(", ")}**: ${problem.detail}${body}`;
    });
  return [headline, ...sections, FIX_REQUEST].join("\n\n");
}
