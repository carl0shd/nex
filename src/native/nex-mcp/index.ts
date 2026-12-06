import { BrowserWindow } from "electron";
import { IPC } from "@native/ipc/channels";
import type { NexCommand } from "@native/nex-mcp/types";

export function initNexMcp(): void {}

export function nexMcpStatus(): { running: boolean; port: number | null } {
  return { running: false, port: null };
}

export function sendNexCommand(command: NexCommand): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(IPC.NEX_COMMAND, command);
  }
}
