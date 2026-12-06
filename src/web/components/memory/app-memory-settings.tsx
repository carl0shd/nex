import { useState } from "react";
import type { MemoryStatus } from "@native/memory/types";
import { Monogram } from "@/components/atoms/entity-chip";
import {
  MemorySettings,
  type MemoryScopeItem,
  type MemorySettingsView,
} from "@/components/memory/memory-settings";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { notifyCompact } from "@/lib/notify";
import { workspaceIcon } from "@/lib/workspace-icons";
import { workspaceImageUrl } from "@/lib/workspace-image";
import { useMemoryStore } from "@/stores/memory.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const countOf = (entry: { name: string | null; count: number } | undefined) =>
  entry?.name ? entry.count : null;

function useBusy() {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const run = async (id: string, task: () => Promise<void>) => {
    setBusy((current) => new Set(current).add(id));
    try {
      await task();
    } catch (error) {
      notifyCompact({ tone: "red", title: ipcErrorMessage(error) });
    } finally {
      setBusy((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };
  return { busy, run };
}

export function AppMemorySettings() {
  const status = useMemoryStore((s) => s.status);
  const setup = useMemoryStore((s) => s.setup);
  const setStatus = useMemoryStore((s) => s.setStatus);
  const refresh = useMemoryStore((s) => s.refresh);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const projects = useWorkspaceStore((s) => s.projects);
  const { busy, run } = useBusy();
  if (!status) return null;

  const apply = (next: Promise<MemoryStatus>) =>
    void next
      .then(setStatus)
      .catch((error: unknown) => notifyCompact({ tone: "red", title: ipcErrorMessage(error) }));

  const workspaceItems: MemoryScopeItem[] = status.workspaces.flatMap((entry) => {
    const workspace = workspaces.find((item) => item.id === entry.workspaceId);
    if (!workspace) return [];
    return [
      {
        id: workspace.id,
        name: workspace.name,
        badge: (
          <Monogram
            color={workspace.color}
            image={workspaceImageUrl(workspace.customImage)}
            icon={workspaceIcon(workspace.icon)}
            size="xs"
          >
            {workspace.name[0]}
          </Monogram>
        ),
        count: countOf(entry),
        busy: busy.has(workspace.id),
      },
    ];
  });

  const projectItems: MemoryScopeItem[] = status.projects.flatMap((entry) => {
    const project = projects.find((item) => item.id === entry.projectId);
    if (!project) return [];
    return [
      {
        id: project.id,
        name: project.name,
        context: workspaces.find((item) => item.id === project.workspaceId)?.name,
        count: countOf(entry),
        busy: busy.has(project.id),
      },
    ];
  });

  const view: MemorySettingsView = {
    state: status.state,
    setupDetail: setup?.detail ?? null,
    error: status.error,
    personalCount: status.personal?.count ?? null,
    ownMemory: status.ownMemory,
    workspaces: workspaceItems,
    projects: projectItems,
  };

  return (
    <MemorySettings
      view={view}
      actions={{
        onEnabledChange: (enabled) => apply(window.api.setMemoryEnabled(enabled)),
        onRetry: () => apply(window.api.setupMemory()),
        onOpenPersonal: () => void window.api.openMemoryFolder(),
        onOwnMemoryChange: (on) => apply(window.api.setClaudeOwnMemory(on)),
        onWorkspaceChange: (id, on) =>
          void run(id, async () => {
            const workspace = await window.api.setWorkspaceMemory(id, on);
            useWorkspaceStore.setState((state) => ({
              workspaces: state.workspaces.map((item) => (item.id === id ? workspace : item)),
            }));
            await refresh();
          }),
        onProjectChange: (id, on) =>
          void run(id, async () => {
            const project = await window.api.setProjectMemory(id, on);
            useWorkspaceStore.setState((state) => ({
              projects: state.projects.map((item) => (item.id === id ? project : item)),
            }));
            await refresh();
          }),
      }}
    />
  );
}
