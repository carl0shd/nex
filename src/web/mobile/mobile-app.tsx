import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { useEffect } from "react";
import { createHashRouter, RouterProvider, useParams } from "react-router";
import ErrorBoundary from "@/components/error-boundary";
import { AppMobileHome } from "@/components/mobile/app-mobile-home";
import { AppMobileNexCommands } from "@/components/mobile/app-mobile-nex-commands";
import { AppMobileTask } from "@/components/mobile/app-mobile-task";
import { Toaster } from "@/components/primitives/toaster";
import { AppCloseTask } from "@/components/task/app-close-task";
import { useEnvironments } from "@/hooks/use-environments";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useMemoryStore } from "@/stores/memory.store";
import { usePermissionStore } from "@/stores/permission.store";
import { usePreferencesStore } from "@/stores/preferences.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useSettingsStore } from "@/stores/settings.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { syncPush } from "./push";

function TaskScreen() {
  const { id = "" } = useParams();
  return <AppMobileTask key={id} />;
}

const router = createHashRouter([
  { path: "/", element: <AppMobileHome /> },
  { path: "/task/:id", element: <TaskScreen /> },
  { path: "*", element: <AppMobileHome /> },
]);

const taskPath = (id: string) => `/task/${id}`;
const TASK_ROUTE = /^\/task\/([^/]+)$/;

function routedTaskId(pathname: string): string | null {
  const match = TASK_ROUTE.exec(pathname);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function useFollowActiveTask() {
  useEffect(() => {
    useWorkspaceStore.setState({ activeTaskId: routedTaskId(router.state.location.pathname) });
    const offStore = useWorkspaceStore.subscribe((state, previous) => {
      const id = state.activeTaskId;
      if (!id || id === previous.activeTaskId) return;
      if (router.state.location.pathname !== taskPath(id)) void router.navigate(taskPath(id));
    });
    const offRouter = router.subscribe(({ location }) => {
      const id = routedTaskId(location.pathname);
      if (useWorkspaceStore.getState().activeTaskId !== id) {
        useWorkspaceStore.setState({ activeTaskId: id });
      }
    });
    return () => {
      offStore();
      offRouter();
    };
  }, []);
}

export function MobileApp() {
  useEnvironments();
  useKeyboardInset();
  useFollowActiveTask();
  const loadSettings = useSettingsStore((s) => s.load);
  const loadPreferences = usePreferencesStore((s) => s.load);
  const loadWorkspaces = useWorkspaceStore((s) => s.load);
  const startPermissions = usePermissionStore((s) => s.start);
  const loadSavedAgents = useSavedAgentsStore((s) => s.load);
  const loadMemory = useMemoryStore((s) => s.load);

  useEffect(() => void syncPush(), []);

  useEffect(() => {
    void loadSettings();
    void loadPreferences();
    void loadWorkspaces();
    void startPermissions();
    void loadSavedAgents();
    void loadMemory();
  }, [
    loadSettings,
    loadPreferences,
    loadWorkspaces,
    startPermissions,
    loadSavedAgents,
    loadMemory,
  ]);

  return (
    <ErrorBoundary>
      <HotkeysProvider>
        <RouterProvider router={router} />
        <AppMobileNexCommands />
        <AppCloseTask />
        <Toaster />
      </HotkeysProvider>
    </ErrorBoundary>
  );
}
