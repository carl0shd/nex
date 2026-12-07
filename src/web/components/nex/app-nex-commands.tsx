import { useEffect } from "react";
import { isViewing, quietPlacement } from "@/components/nex/nex-reaction";
import { reloadSessionNotes } from "@/lib/session-notes";
import { URGENT_TOAST_MS, notify, notifyCompact } from "@/lib/notify";
import { sessionPlace } from "@/lib/session-place";
import { shownSessions } from "@/lib/sidebar-model";
import { usePreferencesStore } from "@/stores/preferences.store";
import { useAgentBrowserStore } from "@/stores/agent-browser.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import type { NexCommand, NexView } from "@native/nex-mcp/types";

type OpenFile = Extract<NexCommand, { type: "open-file" }>;

const store = () => useWorkspaceStore.getState();

function placeQuietly(sessionId: string, view: NexView) {
  const { card, dock } = quietPlacement(view);
  if (card) store().setTaskView(sessionId, card);
  if (dock) store().setDock(sessionId, { open: true, tab: dock });
}

function show(sessionId: string, view: NexView) {
  if (isViewing(sessionId, store())) store().showInTask(sessionId, view);
  else placeQuietly(sessionId, view);
}

function openFile({ sessionId, path, line, diff }: OpenFile) {
  if (isViewing(sessionId, store())) {
    store().revealFile(sessionId, { path, line, diff });
    return;
  }
  useWorkspaceStore.setState((state) => ({
    fileRequest: { sessionId, path, line, diff, request: (state.fileRequest?.request ?? 0) + 1 },
  }));
  placeQuietly(sessionId, diff ? "changes" : "files");
}

function alert(sessionId: string, message: string) {
  const { workspaces, personalWorkspace, projects, generalProjects, sessions, openTask } = store();
  const session = shownSessions({ workspaces, projects, generalProjects, sessions }).find(
    (item) => item.id === sessionId,
  );
  const place =
    session && sessionPlace(session, { workspaces, personalWorkspace, projects, generalProjects });
  if (!session || !place) return;
  const title = session.title || session.name;
  const { sound } = usePreferencesStore.getState().prefs;
  if (sound !== "None") void window.api.playSound(sound);
  if (!window.api.isWindowFocused()) {
    const notification = new Notification(title, { body: message, silent: true });
    notification.onclick = () => {
      window.focus();
      openTask(sessionId);
    };
  }
  notify(
    {
      tone: "blue",
      status: "Message",
      meta: place.project?.name ?? place.workspace.name,
      title,
      body: message,
      actions: [{ label: "Open", kind: "neutral", onClick: () => openTask(sessionId) }],
    },
    { id: `nex-notify:${sessionId}`, duration: URGENT_TOAST_MS },
  );
}

function react(command: NexCommand) {
  switch (command.type) {
    case "show":
      show(command.sessionId, command.view);
      break;
    case "open-file":
      openFile(command);
      break;
    case "open-task":
      store().openTask(command.sessionId);
      break;
    case "browser-open":
      if (!isViewing(command.sessionId, store())) break;
      if (command.url) useAgentBrowserStore.getState().requestOpen(command.sessionId, command.url);
      store().showInTask(command.sessionId, "browser");
      break;
    case "browser-activity":
      useAgentBrowserStore
        .getState()
        .report(command.sessionId, command.status, command.url, command.point);
      break;
    case "notify":
      alert(command.sessionId, command.message);
      break;
    case "notes-changed":
      reloadSessionNotes(command.sessionId);
      break;
  }
}

const MCP_SETTLE_MS = 20_000;

function useNexToolsWarning() {
  useEffect(() => {
    const timer = setTimeout(() => {
      void window.api
        .getNexMcpStatus()
        .then((status) => {
          if (status && !status.running) {
            notifyCompact({ tone: "red", title: "Claude can’t control Nex right now" });
          }
        })
        .catch(() => {});
    }, MCP_SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
}

export function AppNexCommands() {
  useEffect(() => window.api.onNexCommand(react), []);
  useNexToolsWarning();
  return null;
}
