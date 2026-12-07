import { writeFile } from "fs/promises";
import { join } from "path";
import {
  BrowserWindow,
  app,
  session as electronSession,
  webContents,
  type WebContents,
} from "electron";
import { BROWSER_PARTITION } from "@native/browser/partition";

const HIDDEN_SIZE = { width: 1280, height: 800 };
const CONSOLE_KEEP = 200;
const LOAD_TIMEOUT_MS = 20_000;
const SETTLE_MS = 250;
const HIDDEN_IDLE_MS = 10 * 60_000;

export interface ConsoleLine {
  level: string;
  message: string;
  source: string;
}

const panels = new Map<string, number>();
const hidden = new Map<string, BrowserWindow>();
const consoles = new Map<string, ConsoleLine[]>();
const watched = new WeakSet<WebContents>();
const attachWaiters = new Map<string, Set<() => void>>();
const lastUrls = new Map<string, string>();
const allowedHosts = new Map<string, Set<string>>();
const idleTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const hostAllowed = (sessionId: string, host: string) =>
  allowedHosts.get(sessionId)?.has(host) ?? false;

export function allowHost(sessionId: string, host: string): void {
  const hosts = allowedHosts.get(sessionId) ?? new Set<string>();
  hosts.add(host);
  allowedHosts.set(sessionId, hosts);
}

function remember(sessionId: string, line: ConsoleLine) {
  const lines = consoles.get(sessionId) ?? [];
  lines.push(line);
  if (lines.length > CONSOLE_KEEP) lines.splice(0, lines.length - CONSOLE_KEEP);
  consoles.set(sessionId, lines);
}

function watch(sessionId: string, contents: WebContents) {
  if (watched.has(contents)) return;
  watched.add(contents);
  const track = (_event: unknown, url: string) => {
    if (/^https?:/.test(url)) lastUrls.set(sessionId, url);
  };
  contents.on("did-navigate", track);
  contents.on("did-navigate-in-page", track);
  contents.on("console-message", (details) => {
    const source = details.sourceId ? `${details.sourceId}:${details.lineNumber}` : "";
    remember(sessionId, { level: details.level, message: details.message, source });
  });
  contents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
    if (isMainFrame && code !== -3) {
      remember(sessionId, { level: "error", message: `${description} (${url})`, source: "load" });
    }
  });
  contents.on("render-process-gone", (_event, details) =>
    remember(sessionId, {
      level: "error",
      message: `The page crashed: ${details.reason}`,
      source: "",
    }),
  );
}

const alive = (contents: WebContents | undefined | null): contents is WebContents =>
  Boolean(contents && !contents.isDestroyed());

function panelContents(sessionId: string): WebContents | null {
  const id = panels.get(sessionId);
  const contents = id === undefined ? null : webContents.fromId(id);
  return alive(contents) ? contents : null;
}

function closeHidden(sessionId: string) {
  const window = hidden.get(sessionId);
  hidden.delete(sessionId);
  clearTimeout(idleTimers.get(sessionId));
  idleTimers.delete(sessionId);
  if (!window || window.isDestroyed()) return;
  if (!window.webContents.isLoading()) window.destroy();
  else {
    window.webContents.once("did-stop-loading", () => window.destroy());
    setTimeout(() => !window.isDestroyed() && window.destroy(), LOAD_TIMEOUT_MS);
  }
}

function touch(sessionId: string) {
  clearTimeout(idleTimers.get(sessionId));
  if (!hidden.has(sessionId)) return;
  idleTimers.set(
    sessionId,
    setTimeout(() => closeHidden(sessionId), HIDDEN_IDLE_MS),
  );
}

export function attachPanel(sessionId: string, contentsId: number): void {
  const contents = webContents.fromId(contentsId);
  if (!alive(contents) || contents.getType() !== "webview") return;
  if (contents.session !== electronSession.fromPartition(BROWSER_PARTITION)) return;
  panels.set(sessionId, contentsId);
  watch(sessionId, contents);
  const url = lastUrls.get(sessionId);
  if (hidden.has(sessionId) && url && url !== contents.getURL()) {
    void contents.loadURL(url).catch(() => {});
  }
  closeHidden(sessionId);
  for (const wake of attachWaiters.get(sessionId) ?? []) wake();
  attachWaiters.delete(sessionId);
}

export function detachPanel(sessionId: string, contentsId: number): void {
  if (panels.get(sessionId) === contentsId) panels.delete(sessionId);
}

export function waitForPanel(sessionId: string, ms: number): Promise<boolean> {
  if (panelContents(sessionId)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const waiters = attachWaiters.get(sessionId) ?? new Set<() => void>();
    const wake = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      waiters.delete(wake);
      resolve(false);
    }, ms);
    waiters.add(wake);
    attachWaiters.set(sessionId, waiters);
  });
}

function hiddenContents(sessionId: string): WebContents {
  const existing = hidden.get(sessionId);
  if (existing && !existing.isDestroyed()) return existing.webContents;
  const window = new BrowserWindow({
    ...HIDDEN_SIZE,
    show: false,
    skipTaskbar: true,
    webPreferences: {
      partition: BROWSER_PARTITION,
      offscreen: true,
      backgroundThrottling: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    void window.webContents.loadURL(url).catch(() => {});
    return { action: "deny" };
  });
  hidden.set(sessionId, window);
  watch(sessionId, window.webContents);
  return window.webContents;
}

export interface AgentPage {
  contents: WebContents;
  visible: boolean;
}

export function agentPage(sessionId: string): AgentPage {
  const panel = panelContents(sessionId);
  if (panel) return { contents: panel, visible: true };
  const contents = hiddenContents(sessionId);
  touch(sessionId);
  return { contents, visible: false };
}

export function hasAgentPage(sessionId: string): boolean {
  const window = hidden.get(sessionId);
  return Boolean(panelContents(sessionId) || (window && !window.isDestroyed()));
}

export async function currentPage(sessionId: string): Promise<AgentPage | null> {
  if (hasAgentPage(sessionId)) {
    const page = agentPage(sessionId);
    if (page.contents.getURL()) return page;
  }
  const url = lastUrls.get(sessionId);
  if (!url) return null;
  const page = agentPage(sessionId);
  await loadPage(page.contents, url);
  return agentPage(sessionId);
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function settle(contents: WebContents): Promise<void> {
  await delay(SETTLE_MS);
  if (contents.isDestroyed() || !contents.isLoading()) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      contents.off("did-stop-loading", done);
      resolve();
    }, LOAD_TIMEOUT_MS);
    contents.once("did-stop-loading", done);
  });
}

export async function loadPage(contents: WebContents, url: string): Promise<string | null> {
  let status: number | null = null;
  const onNavigate = (_event: unknown, _url: string, code: number) => {
    status = code;
  };
  contents.on("did-navigate", onNavigate);
  const stop = () => !contents.isDestroyed() && contents.off("did-navigate", onNavigate);
  try {
    await Promise.race([
      contents.loadURL(url),
      delay(LOAD_TIMEOUT_MS).then(() => {
        throw new Error("The page took more than 20 seconds to load.");
      }),
    ]);
    return status && status >= 400 ? `HTTP ${status}` : null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (contents.isDestroyed() || message.includes("ERR_ABORTED")) return null;
    return message.replace(/^Error invoking remote method '[^']+': /, "");
  } finally {
    stop();
  }
}

export function consoleLines(sessionId: string, clear: boolean): ConsoleLine[] {
  const lines = consoles.get(sessionId) ?? [];
  if (clear) consoles.set(sessionId, []);
  return lines;
}

const stamp = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} at ${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}`;
};

export async function savePanelScreenshot(sessionId: string): Promise<string | null> {
  const contents = panelContents(sessionId);
  if (!contents) return null;
  const image = await contents.capturePage();
  if (image.isEmpty()) return null;
  const path = join(app.getPath("downloads"), `Nex screenshot ${stamp(new Date())}.png`);
  await writeFile(path, image.toPNG());
  return path;
}

export async function pageFrame(sessionId: string, width: number): Promise<string | null> {
  const window = hidden.get(sessionId);
  const contents =
    panelContents(sessionId) ?? (window && !window.isDestroyed() ? window.webContents : null);
  if (!contents || !contents.getURL()) return null;
  let image = await contents.capturePage();
  if (image.isEmpty()) return null;
  if (image.getSize().width > width) image = image.resize({ width });
  return `data:image/jpeg;base64,${image.toJPEG(70).toString("base64")}`;
}

export async function clearBrowsingData(): Promise<void> {
  const browser = electronSession.fromPartition(BROWSER_PARTITION);
  await Promise.all([browser.clearStorageData(), browser.clearCache()]);
}

export function closeAgentBrowser(sessionId: string): void {
  closeHidden(sessionId);
  panels.delete(sessionId);
  consoles.delete(sessionId);
  lastUrls.delete(sessionId);
  allowedHosts.delete(sessionId);
}
