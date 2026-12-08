export interface BranchMove {
  branch: string;
  base: string;
  name: string;
  worktreePath: string;
  envSlug: string;
  forced: boolean;
  stage: "pending" | "announce";
}

export type MoveTail = "continue" | "forced" | "answer";

const TAILS: Record<MoveTail, string> = {
  continue: "Continue with what you were about to do.",
  forced: "The user moved this conversation themselves. Then answer the message below.",
  answer: "Then answer the message below.",
};

export const moveTail = (move: Pick<BranchMove, "forced">, clean: boolean): MoveTail =>
  clean ? "continue" : move.forced ? "forced" : "answer";

export function moveAnnouncement(
  move: Pick<BranchMove, "branch" | "base" | "worktreePath">,
  project: { name: string; path: string },
  tail: MoveTail,
): string {
  return [
    `[Nex: moved to ${move.branch} from ${move.base}]`,
    `You now work in ${move.worktreePath}, a git worktree of ${project.name} on the branch ${move.branch}. Paths under ${project.path} that you read before belong to the main checkout: use the same relative paths in your working folder and never edit the main checkout. ${TAILS[tail]}`,
    "[/Nex]",
  ].join("\n");
}

export const isBranchMove = (value: unknown): value is BranchMove => {
  const move = value as Partial<BranchMove> | null;
  return (
    typeof move === "object" &&
    move !== null &&
    typeof move.branch === "string" &&
    typeof move.worktreePath === "string" &&
    (move.stage === "pending" || move.stage === "announce")
  );
};
