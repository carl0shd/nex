import { create } from "zustand";
import { FRAME_TOO_LARGE, MAX_FRAME_BYTES, PHONE_UNAVAILABLE } from "@native/mobile/bridge-methods";

export type ConnectionStatus = "connecting" | "online" | "offline";

export const useConnectionStore = create<{ status: ConnectionStatus }>(() => ({
  status: "connecting",
}));

type ResultFrame =
  | { t: "result"; id: number; ok: true; value: unknown }
  | { t: "result"; id: number; ok: false; error: string };

type EventFrame = { t: "event"; channel: string; payload: unknown };

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

const REVOKED_CLOSE_CODE = 4401;
const BACKOFF_MS = [1000, 2000, 5000, 10_000];
const UNREACHABLE = "Can't reach your Mac";

const socketUrl = () => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;

export class MobileConnection {
  private socket: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();
  private outbox: string[] = [];
  private listeners = new Map<string, Set<(payload: unknown) => void>>();
  private watches = new Map<string, { method: string; args: unknown[]; count: number }>();
  private watchedSessions: string[] = [];
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private connectedOnce = false;
  private stopped = false;

  constructor(
    private readonly onResync: () => void,
    private readonly onRevoked: () => void,
  ) {}

  start(): void {
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("online", this.reconnectNow);
    this.open();
  }

  restart(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.open();
  }

  call(method: string, args: unknown[], stop = false): Promise<unknown> {
    const id = this.nextId++;
    const frame = JSON.stringify({ t: "call", id, method, args, ...(stop ? { stop } : {}) });
    if (new Blob([frame]).size > MAX_FRAME_BYTES) return Promise.reject(new Error(FRAME_TOO_LARGE));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send(frame);
    });
  }

  on(channel: string, listener: (payload: unknown) => void): () => void {
    const set = this.listeners.get(channel) ?? new Set();
    set.add(listener);
    this.listeners.set(channel, set);
    return () => set.delete(listener);
  }

  watch(method: string, args: unknown[]): () => void {
    const key = JSON.stringify([method, args]);
    const entry = this.watches.get(key) ?? { method, args, count: 0 };
    entry.count += 1;
    this.watches.set(key, entry);
    if (entry.count === 1 && this.isOpen()) void this.call(method, args).catch(() => {});
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      entry.count -= 1;
      if (entry.count > 0) return;
      this.watches.delete(key);
      if (this.isOpen()) void this.call(method, args, true).catch(() => {});
    };
  }

  watchSessions(sessionIds: string[]): void {
    this.watchedSessions = sessionIds;
    this.sendNow(JSON.stringify({ t: "watch", sessionIds }));
  }

  private isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  private send(frame: string) {
    if (this.isOpen()) this.socket!.send(frame);
    else this.outbox.push(frame);
  }

  private sendNow(frame: string) {
    if (this.isOpen()) this.socket!.send(frame);
  }

  private open() {
    if (this.stopped || this.socket) return;
    this.clearRetry();
    useConnectionStore.setState({ status: "connecting" });
    const socket = new WebSocket(socketUrl());
    this.socket = socket;
    socket.addEventListener("open", () => this.opened(socket));
    socket.addEventListener("message", (event) => this.receive(event.data));
    socket.addEventListener("close", (event) => this.closed(socket, event.code));
  }

  private opened(socket: WebSocket) {
    if (socket !== this.socket) return;
    this.attempt = 0;
    useConnectionStore.setState({ status: "online" });
    socket.send(JSON.stringify({ t: "visible", visible: document.visibilityState === "visible" }));
    if (this.watchedSessions.length > 0) {
      socket.send(JSON.stringify({ t: "watch", sessionIds: this.watchedSessions }));
    }
    for (const { method, args } of this.watches.values()) {
      void this.call(method, args).catch(() => {});
    }
    for (const frame of this.outbox.splice(0)) socket.send(frame);
    if (this.connectedOnce) this.onResync();
    this.connectedOnce = true;
  }

  private receive(data: unknown) {
    if (typeof data !== "string") return;
    let frame: ResultFrame | EventFrame;
    try {
      frame = JSON.parse(data) as ResultFrame | EventFrame;
    } catch {
      return;
    }
    if (frame.t === "result") {
      const call = this.pending.get(frame.id);
      if (!call) return;
      this.pending.delete(frame.id);
      if (frame.ok) call.resolve(frame.value);
      else call.reject(new Error(frame.error || PHONE_UNAVAILABLE));
      return;
    }
    for (const listener of this.listeners.get(frame.channel) ?? []) listener(frame.payload);
  }

  private closed(socket: WebSocket, code: number) {
    if (socket !== this.socket) return;
    this.socket = null;
    this.outbox.length = 0;
    for (const call of this.pending.values()) call.reject(new Error(UNREACHABLE));
    this.pending.clear();
    if (code === REVOKED_CLOSE_CODE) return this.revoke();
    useConnectionStore.setState({ status: "offline" });
    this.scheduleRetry();
  }

  private revoke() {
    this.stopped = true;
    this.clearRetry();
    useConnectionStore.setState({ status: "offline" });
    this.onRevoked();
  }

  private scheduleRetry() {
    this.clearRetry();
    if (this.stopped) return;
    const delay = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)];
    this.attempt += 1;
    this.retry = setTimeout(() => void this.checkAndOpen(), delay);
  }

  private async checkAndOpen() {
    try {
      const response = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" });
      if (response.status === 401) return this.revoke();
    } catch {
      return this.scheduleRetry();
    }
    this.open();
  }

  private clearRetry() {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
  }

  private readonly reconnectNow = () => {
    if (this.stopped || this.socket) return;
    this.attempt = 0;
    void this.checkAndOpen();
  };

  private readonly onVisibility = () => {
    const visible = document.visibilityState === "visible";
    this.sendNow(JSON.stringify({ t: "visible", visible }));
    if (visible) this.reconnectNow();
  };
}
