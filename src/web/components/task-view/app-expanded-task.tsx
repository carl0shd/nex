import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { AppTaskCard } from "@/components/task/app-task-card";
import { useWorkspaceStore } from "@/stores/workspace.store";

export function AppExpandedTask({ sessionId }: { sessionId: string }) {
  const closeFocus = useWorkspaceStore((s) => s.closeFocus);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 px-6 pt-3 pb-6">
      <div className="flex shrink-0 items-center">
        <Button variant="quiet" size="sm" onClick={closeFocus}>
          <ArrowLeft width={12} height={12} strokeWidth={2.25} />
          Back to tasks
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        <AppTaskCard key={sessionId} sessionId={sessionId} layout="fill" />
      </div>
    </div>
  );
}
