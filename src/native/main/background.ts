import { app } from "electron";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import { agentStates } from "@native/agents/agent-runner";
import { pendingPermissions } from "@native/agents/permissions";
import {
  getMainWindow,
  onMainWindowVisibility,
  openMainWindow,
  setLaunchHidden,
} from "@native/main/app-window";
import { launchedAtLogin, syncLoginItem } from "@native/main/login-item";
import { readPreferences } from "@native/main/preferences";
import { hideTray, showTray, trayShown, updateTray } from "@native/main/tray";
import { trayState, type TrayState } from "@native/main/tray-state";
import { sendNexCommand } from "@native/nex-mcp";

const TRAY_POLL_MS = 3_000;

let launchedHidden = false;
let poll: ReturnType<typeof setInterval> | null = null;

function readTrayState(): TrayState {
  return trayState({
    sessions: sessionRepo.getAll(),
    projects: projectRepo.getAll(),
    workspaces: workspaceRepo.getAll(),
    asking: pendingPermissions().map((request) => request.sessionId),
    running: Object.entries(agentStates())
      .filter(([, state]) => state === "running")
      .map(([sessionId]) => sessionId),
  });
}

function openTask(sessionId: string) {
  openMainWindow();
  sendNexCommand({ type: "open-task", sessionId });
}

const trayWanted = () => launchedHidden || readPreferences().keepInMenuBar === true;

function syncTray() {
  if (!trayWanted()) {
    hideTray();
    if (poll) clearInterval(poll);
    poll = null;
    return;
  }
  if (trayShown()) return;
  showTray({ open: openMainWindow, openTask, read: readTrayState });
  poll = setInterval(() => updateTray(readTrayState()), TRAY_POLL_MS);
}

function syncDock() {
  if (!app.dock) return;
  const window = getMainWindow();
  const hidden = window ? !window.isVisible() : launchedHidden;
  if (trayWanted() && hidden) app.dock.hide();
  else if (!app.dock.isVisible()) void app.dock.show();
}

export function initBackground(): void {
  launchedHidden = launchedAtLogin();
  setLaunchHidden(launchedHidden);
  onMainWindowVisibility(syncDock);
  syncTray();
  syncDock();
}

export function applyBackgroundPreferences(): void {
  syncLoginItem(readPreferences().openAtLogin === true);
  syncTray();
  syncDock();
}
