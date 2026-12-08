import { GitBranch } from "lucide-react";
import { Button } from "@/components/atoms/button";
import type { StartBranchAction } from "@/hooks/use-start-branch";

export function StartBranchButton({ action }: { action: StartBranchAction }) {
  return (
    <Button variant="quiet" size="xs" disabled={action.disabled} onClick={action.run}>
      <GitBranch width={12} height={12} strokeWidth={2} />
      Start a branch
    </Button>
  );
}
