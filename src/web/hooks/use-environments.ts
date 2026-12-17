import { useEffect } from "react";
import { useEnvironmentsStore } from "@/stores/environments.store";

const REFRESH_MS = 20_000;

export function useEnvironments(): void {
  const load = useEnvironmentsStore((s) => s.load);
  const loadTasks = useEnvironmentsStore((s) => s.loadTasks);
  const refresh = useEnvironmentsStore((s) => s.refresh);
  useEffect(() => {
    load();
    loadTasks();
  }, [load, loadTasks]);
  useEffect(() => {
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
  }, [refresh]);
}

export function useViewedEnvironment(sessionId: string | null): void {
  useEffect(() => {
    void window.api.viewTaskEnvironment(sessionId);
  }, [sessionId]);
}
