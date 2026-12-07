import { ipcMain } from "electron";
import type { IPCChannel } from "./channels";

export interface IpcSender {
  id: number;
  send(channel: string, payload?: unknown): void;
  isDestroyed(): boolean;
  once(event: "destroyed", listener: () => void): unknown;
  on?(
    event: "did-start-navigation",
    listener: (details: { isMainFrame: boolean; isSameDocument: boolean }) => void,
  ): unknown;
}

export interface IpcCallEvent {
  sender: IpcSender;
}

type Handler = (event: IpcCallEvent, ...args: any[]) => unknown;

const handlers = new Map<string, Handler>();

export function handle(channel: IPCChannel, handler: Handler): void {
  handlers.set(channel, handler);
  ipcMain.handle(channel, (event, ...args) => handler(event, ...args));
}

export async function invokeHandler(
  channel: string,
  event: IpcCallEvent,
  args: readonly unknown[],
): Promise<unknown> {
  const handler = handlers.get(channel);
  if (!handler) throw new Error(`No handler for ${channel}`);
  return handler(event, ...args);
}

export const registeredChannels = (): ReadonlySet<string> => new Set(handlers.keys());
