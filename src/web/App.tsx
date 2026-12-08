import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { useEffect } from "react";
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router";
import ErrorBoundary from "@/components/error-boundary";
import AppShell from "@/components/layout/app-shell";
import Settings from "@/routes/settings";
import Home from "@/routes/home";
import { useSystemTheme } from "@/hooks/use-system-theme";
import { usePermissionStore } from "@/stores/permission.store";
import { useApplyPreferences } from "@/hooks/use-apply-preferences";
import { usePreferencesStore } from "@/stores/preferences.store";
import { useSettingsStore } from "@/stores/settings.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useMemoryStore } from "@/stores/memory.store";
import { useBranchProgressStore } from "@/stores/branch-progress.store";
import { watchWindowVisibility } from "@/stores/attention.store";

const routes: RouteObject[] = [
  { index: true, element: <Home /> },
  { path: "settings", element: <Settings /> },
];

const router = createMemoryRouter([{ path: "/", element: <AppShell />, children: routes }]);

function App(): React.JSX.Element {
  useSystemTheme();
  const loadSettings = useSettingsStore((s) => s.load);
  const loadPreferences = usePreferencesStore((s) => s.load);
  useApplyPreferences();
  const loadWorkspaces = useWorkspaceStore((s) => s.load);
  const startPermissions = usePermissionStore((s) => s.start);
  const loadSavedAgents = useSavedAgentsStore((s) => s.load);
  const loadMemory = useMemoryStore((s) => s.load);
  const loadBranchProgress = useBranchProgressStore((s) => s.load);

  useEffect(() => watchWindowVisibility(), []);

  useEffect(() => {
    void Promise.all([
      loadSettings(),
      loadPreferences(),
      loadWorkspaces(),
      document.fonts.load('13px "Inter Variable"'),
    ]).finally(() => window.api.showWindow());
    void startPermissions();
    void loadSavedAgents();
    void loadMemory();
    void loadBranchProgress();
  }, [
    loadSettings,
    loadPreferences,
    loadWorkspaces,
    startPermissions,
    loadSavedAgents,
    loadMemory,
    loadBranchProgress,
  ]);

  return (
    <ErrorBoundary>
      <HotkeysProvider>
        <RouterProvider router={router} />
      </HotkeysProvider>
    </ErrorBoundary>
  );
}

export default App;
