import { BrowserWindow } from "electron";

type Sink = (channel: string, payload: unknown) => void;

const sinks = new Set<Sink>();

export function addBroadcastSink(sink: Sink): () => void {
  sinks.add(sink);
  return () => sinks.delete(sink);
}

export function notifySinks(channel: string, payload?: unknown): void {
  for (const sink of sinks) {
    try {
      sink(channel, payload);
    } catch (error) {
      console.warn(`A broadcast sink failed on ${channel}:`, error);
    }
  }
}

export function broadcast(channel: string, payload?: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
  notifySinks(channel, payload);
}
