import { useEffect, useState } from "react";
import { useWorkspaceStore } from "@/stores/workspace.store";

const known = new Map<string, boolean>();

export function useIsGitProject(
  projectId: string | null | undefined,
  whileUnknown = false,
): boolean {
  const path = useWorkspaceStore((s) =>
    projectId ? s.projects.find((project) => project.id === projectId)?.path : undefined,
  );
  const [, setVersion] = useState(0);
  useEffect(() => {
    if (!path || known.has(path)) return;
    let cancelled = false;
    void window.api
      .isGitRepo(path)
      .catch(() => false)
      .then((isRepo) => {
        known.set(path, isRepo);
        if (!cancelled) setVersion((version) => version + 1);
      });
    return () => {
      cancelled = true;
    };
  }, [path]);
  return path ? (known.get(path) ?? whileUnknown) : false;
}
