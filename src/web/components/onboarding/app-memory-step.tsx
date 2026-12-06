import { useState } from "react";
import { MemoryStep, type MemoryStepPhase } from "@/components/onboarding/memory-step";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { notifyCompact } from "@/lib/notify";
import { useMemoryStore } from "@/stores/memory.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

export function AppMemoryStep({
  workspaceId,
  projectId,
  onBack,
  onContinue,
}: {
  workspaceId: string | null;
  projectId: string | null;
  onBack: () => void;
  onContinue: () => void;
}) {
  const status = useMemoryStore((s) => s.status);
  const setup = useMemoryStore((s) => s.setup);
  const setStatus = useMemoryStore((s) => s.setStatus);
  const workspace = useWorkspaceStore((s) => s.workspaces.find((item) => item.id === workspaceId));
  const project = useWorkspaceStore((s) =>
    s.projects.find((item) => item.id === projectId && item.kind === "code"),
  );
  const [projectOn, setProjectOn] = useState(true);
  const [saving, setSaving] = useState(false);

  const phase: MemoryStepPhase =
    status?.state === "ready"
      ? "ready"
      : status?.state === "failed" || setup?.step === "failed"
        ? "failed"
        : status?.state === "installing" || setup
          ? "running"
          : "offer";

  const turnOn = () =>
    void window.api
      .setupMemory()
      .then(setStatus)
      .catch((error: unknown) => notifyCompact({ tone: "red", title: ipcErrorMessage(error) }));

  const finish = async () => {
    if (saving) return;
    if (project && projectOn && !project.brain) {
      setSaving(true);
      try {
        const updated = await window.api.setProjectMemory(project.id, true);
        useWorkspaceStore.setState((state) => ({
          projects: state.projects.map((item) => (item.id === updated.id ? updated : item)),
        }));
      } catch (error) {
        notifyCompact({ tone: "red", title: ipcErrorMessage(error) });
      } finally {
        setSaving(false);
      }
    }
    onContinue();
  };

  return (
    <MemoryStep
      phase={phase}
      detail={setup?.step === "failed" ? null : setup?.detail}
      error={status?.error ?? (setup?.step === "failed" ? setup.detail : null)}
      workspace={workspace?.name ?? "Your workspace"}
      project={project?.name ?? null}
      projectOn={projectOn}
      onProjectChange={setProjectOn}
      onBack={onBack}
      onTurnOn={turnOn}
      onSkip={onContinue}
      onContinue={() => void finish()}
    />
  );
}
