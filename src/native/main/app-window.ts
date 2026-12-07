import { BrowserWindow, app, screen, shell } from "electron";
import { join } from "path";
import { is } from "@electron-toolkit/utils";
import * as settings from "@native/db/repositories/settings.repo";
import { IPC } from "@native/ipc/channels";
import { resetAttention, setWindowShown } from "@native/agents/attention";

interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized: boolean;
}

let mainWindow: BrowserWindow | null = null;
let quitting = false;
let pendingMaximize = false;
let launchHidden = false;
const visibilityListeners = new Set<() => void>();

export function setLaunchHidden(hidden: boolean): void {
  launchHidden = hidden;
}

export function onMainWindowVisibility(listener: () => void): () => void {
  visibilityListeners.add(listener);
  return () => visibilityListeners.delete(listener);
}

const notifyVisibility = () => {
  for (const listener of visibilityListeners) listener();
};

export function setQuitting(value: boolean): void {
  quitting = value;
}

export function createMainWindow(): BrowserWindow {
  const saved = settings.get<WindowState | null>("window-state", null);
  const { width: screenW, height: screenH } = screen.getPrimaryDisplay().workAreaSize;
  const state = saved ?? { width: screenW, height: screenH, isMaximized: true };

  mainWindow = new BrowserWindow({
    ...state,
    minWidth: 1024,
    minHeight: 768,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 12, y: 16 },
    transparent: true,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
      webviewTag: true,
    },
  });

  pendingMaximize = state.isMaximized;

  mainWindow.on("closed", () => {
    mainWindow = null;
    setWindowShown(false);
    notifyVisibility();
  });
  mainWindow.on("show", notifyVisibility);
  mainWindow.on("hide", notifyVisibility);

  const appWindow = mainWindow;
  const trackShown = () => setWindowShown(appWindow.isVisible() && !appWindow.isMinimized());
  setWindowShown(false);
  appWindow.on("show", trackShown);
  appWindow.on("hide", trackShown);
  appWindow.on("minimize", trackShown);
  appWindow.on("restore", trackShown);
  appWindow.webContents.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) resetAttention();
  });
  appWindow.webContents.on("render-process-gone", resetAttention);

  const sendFocus = () => {
    if (mainWindow) mainWindow.webContents.send(IPC.WINDOW_FOCUS, mainWindow.isFocused());
  };
  mainWindow.on("focus", sendFocus);
  mainWindow.on("blur", sendFocus);
  mainWindow.webContents.on("did-finish-load", sendFocus);

  mainWindow.on("enter-full-screen", () => {
    mainWindow?.webContents.send(IPC.FULLSCREEN_CHANGE, true);
  });

  mainWindow.on("leave-full-screen", () => {
    mainWindow?.webContents.send(IPC.FULLSCREEN_CHANGE, false);
  });

  mainWindow.on("close", (e) => {
    if (!mainWindow) return;
    const isMaximized = mainWindow.isMaximized();
    const bounds = mainWindow.getBounds();
    settings.set("window-state", {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized,
    });

    if (process.platform === "darwin" && !quitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    try {
      const url = new URL(details.url);
      if (url.protocol === "http:" || url.protocol === "https:") {
        void shell.openExternal(details.url);
      }
    } catch {
      /* ignore malformed urls (e.g. about:blank) */
    }
    return { action: "deny" };
  });

  const csp =
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:";

  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [csp],
      },
    });
  });

  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    const demo = process.env["NEX_DEMO"] ? "?demo" : "";
    mainWindow.loadURL(`${process.env["ELECTRON_RENDERER_URL"]}${demo}`);
  } else {
    mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }

  return mainWindow;
}

export function showMainWindow(): void {
  if (!mainWindow) return;
  if (launchHidden) {
    launchHidden = false;
    return;
  }
  if (pendingMaximize) {
    mainWindow.maximize();
    pendingMaximize = false;
  }
  mainWindow.show();
}

export function openMainWindow(): void {
  launchHidden = false;
  if (!mainWindow) {
    createMainWindow();
    return;
  }
  void app.dock?.show();
  showMainWindow();
  mainWindow.focus();
  app.focus({ steal: true });
}

// macOS also sends activate while launching, so a hidden launch ignores it until the first show request.
export function activateMainWindow(): void {
  if (!launchHidden) openMainWindow();
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}
