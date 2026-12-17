import { EnvironmentsStep } from "@/components/onboarding/environments-step";
import { useEnvironments } from "@/hooks/use-environments";
import { addressesState, engineView } from "@/lib/environments";
import { notifyCompact } from "@/lib/notify";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

export function AppEnvironmentsStep({
  projectId,
  onBack,
  onContinue,
}: {
  projectId: string | null;
  onBack: () => void;
  onContinue: () => void;
}) {
  useEnvironments();
  const status = useEnvironmentsStore((s) => s.status);
  const action = useEnvironmentsStore((s) => s.action);
  const openDockerApp = useEnvironmentsStore((s) => s.openDockerApp);
  const repairAddresses = useEnvironmentsStore((s) => s.repairAddresses);
  const project = useWorkspaceStore((s) => s.projects.find((item) => item.id === projectId));
  if (!status) return null;
  const failed = () => notifyCompact({ tone: "red", title: "Couldn’t turn on .nex addresses" });

  return (
    <EnvironmentsStep
      project={project?.name ?? "your project"}
      engine={engineView(status)}
      addresses={addressesState(status, action)}
      onOpenEngine={() => void openDockerApp()}
      onTurnOnAddresses={() => void repairAddresses().catch(failed)}
      onBack={onBack}
      onContinue={onContinue}
    />
  );
}
