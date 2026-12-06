import { app } from "electron";

const HIDDEN_ARG = "--hidden";

export function launchedAtLogin(): boolean {
  if (process.argv.includes(HIDDEN_ARG)) return true;
  try {
    return app.getLoginItemSettings().wasOpenedAtLogin;
  } catch {
    return false;
  }
}

export function syncLoginItem(openAtLogin: boolean): void {
  if (!app.isPackaged) return;
  try {
    if (app.getLoginItemSettings().openAtLogin !== openAtLogin) {
      app.setLoginItemSettings({ openAtLogin });
    }
  } catch (error) {
    console.warn("Couldn't change the login item:", error);
  }
}
