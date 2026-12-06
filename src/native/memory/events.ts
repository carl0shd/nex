import { BrowserWindow } from "electron";
import { IPC } from "@native/ipc/channels";
import type { MemoryEvent, MemorySetupState } from "@native/memory/types";

function broadcast(channel: string, payload?: unknown) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

let changedTimer: ReturnType<typeof setTimeout> | null = null;

export function memoryChanged(): void {
  if (changedTimer) clearTimeout(changedTimer);
  changedTimer = setTimeout(() => {
    changedTimer = null;
    broadcast(IPC.MEMORY_CHANGED);
  }, 150);
}

export const sendMemoryEvent = (event: MemoryEvent) => broadcast(IPC.MEMORY_EVENT, event);

export const sendSetupProgress = (state: MemorySetupState) =>
  broadcast(IPC.MEMORY_SETUP_PROGRESS, state);
