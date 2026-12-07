import { useEffect } from "react";
import type { NexCommand } from "@native/nex-mcp/types";
import { URGENT_TOAST_MS, notify } from "@/lib/notify";
import { reloadSessionNotes } from "@/lib/session-notes";
import { sessionPlace } from "@/lib/session-place";
import { useAgentBrowserStore } from "@/stores/agent-browser.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const store = () => useWorkspaceStore.getState();
const openOnPhone = (sessionId: string) => useWorkspaceStore.setState({ activeTaskId: sessionId });

function alert(sessionId: string, message: string) {
  const state = store();
  const session = state.sessions.find((item) => item.id === sessionId);
  const place = session && sessionPlace(session, state);
  if (!session || !place) return;
  notify(
    {
      tone: "blue",
      status: "Message",
      meta: place.project?.name ?? place.workspace.name,
      title: session.title || session.name,
      body: message,
      actions: [{ label: "Open", kind: "neutral", onClick: () => openOnPhone(sessionId) }],
    },
    { id: `nex-notify:${sessionId}`, duration: URGENT_TOAST_MS },
  );
}

function react(command: NexCommand) {
  switch (command.type) {
    case "open-task":
      openOnPhone(command.sessionId);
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

export function AppMobileNexCommands() {
  useEffect(() => window.api.onNexCommand(react), []);
  return null;
}
