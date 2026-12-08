import { join } from "path";

export const encodeCwd = (cwd: string) => cwd.replace(/[^A-Za-z0-9]/g, "-");

export interface CopyStep {
  from: string;
  to: string;
}

export interface CopyPlanInput {
  roots: readonly string[];
  ids: readonly string[];
  fromCwd: string;
  toCwd: string;
}

export function claudeCopyPlan({ roots, ids, fromCwd, toCwd }: CopyPlanInput): CopyStep[] {
  if (encodeCwd(fromCwd) === encodeCwd(toCwd)) return [];
  const unique = [...new Set(ids.filter(Boolean))];
  return [...new Set(roots)].flatMap((root) => {
    const from = join(root, "projects", encodeCwd(fromCwd));
    const to = join(root, "projects", encodeCwd(toCwd));
    return unique.flatMap((id) => [
      { from: join(from, `${id}.jsonl`), to: join(to, `${id}.jsonl`) },
      { from: join(from, id), to: join(to, id) },
    ]);
  });
}
