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
