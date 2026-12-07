import { useEffect } from "react";
import { useEnvironmentsStore } from "@/stores/environments.store";

const REFRESH_MS = 20_000;

export function useEnvironments(): void {
  const load = useEnvironmentsStore((s) => s.load);
  const loadTasks = useEnvironmentsStore((s) => s.loadTasks);
  const refresh = useEnvironmentsStore((s) => s.refresh);
  const enabled = useEnvironmentsStore((s) => s.status?.enabled ?? false);
  useEffect(() => load(), [load]);
  useEffect(() => {
    if (enabled) loadTasks();
  }, [enabled, loadTasks]);
  useEffect(() => {
    if (!enabled) return;
    let missed = false;
    const timer = setInterval(() => {
      missed = document.hidden;
      if (!missed) void refresh();
    }, REFRESH_MS);
    const onVisibility = () => {
      if (document.hidden || !missed) return;
      missed = false;
      void refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, refresh]);
}

export function useViewedEnvironment(sessionId: string | null): void {
  const enabled = useEnvironmentsStore((s) => s.status?.enabled ?? false);
  useEffect(() => {
    if (enabled) void window.api.viewTaskEnvironment(sessionId);
  }, [enabled, sessionId]);
}
