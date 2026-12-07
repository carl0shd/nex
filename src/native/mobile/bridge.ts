import type { IncomingMessage } from "http";
import type { Duplex } from "stream";
import { WebSocketServer, type RawData, type WebSocket } from "ws";
import type { IpcCallEvent, IpcSender } from "@native/ipc/registry";
import {
  checkCall,
  checkPhoneCall,
  eventAllowed,
  MOBILE_METHODS,
  PHONE_METHODS,
  senderEventAllowed,
  type GuardContext,
} from "./allowlist";
import { PHONE_UNAVAILABLE, type MobileMethod, type PhoneMethod } from "./bridge-methods";
import {
  MAX_FRAME_BYTES,
  parseClientFrame,
  rewriteNexFileUrls,
  serializeFrame,
  tailTranscript,
  type ServerFrame,
} from "./bridge-frames";
import type { MobileDevice } from "./devices-model";

export type PhoneHandlers = Record<
  PhoneMethod,
  (device: MobileDevice, args: readonly unknown[]) => Promise<unknown>
>;

export interface BridgeDeps {
  invoke(channel: string, event: IpcCallEvent, args: readonly unknown[]): Promise<unknown>;
  guardContext(): GuardContext;
  phone?: PhoneHandlers;
  onClientsChanged?(): void;
}

export interface MobileBridge {
  upgrade(request: IncomingMessage, socket: Duplex, head: Buffer, device: MobileDevice): void;
  publish(channel: string, payload: unknown): void;
  closeDevice(deviceId: string): void;
  closeAll(): void;
  connectedDeviceIds(): ReadonlySet<string>;
  visibleDeviceIds(): ReadonlySet<string>;
}

export const REVOKED_CLOSE_CODE = 4401;
const GOING_AWAY_CLOSE_CODE = 1001;
const CLOSE_GRACE_MS = 1000;
const PING_MS = 25_000;
const MAX_BUFFERED_BYTES = 64 * 1024 * 1024;
const EMPTY_CONTEXT: GuardContext = {
  sessionIds: new Set(),
  terminalIds: new Set(),
  projectIds: new Set(),
  worktreePaths: new Set(),
  projectPaths: new Set(),
  workspaceIds: new Set(),
  agentIds: new Set(),
  accountIds: new Set(),
  savedAgentIds: new Set(),
  permissionTools: new Map(),
  quickCommands: new Map(),
  envServices: new Map(),
};

interface Client {
  device: MobileDevice;
  sender: PhoneSender;
  watched: ReadonlySet<string>;
  visible: boolean;
  alive: boolean;
  closing: boolean;
}

interface PhoneSender extends IpcSender {
  destroy(): void;
}

let nextSenderId = -1;

function phoneSender(socket: WebSocket, write: (frame: ServerFrame) => void): PhoneSender {
  const id = nextSenderId--;
  let destroyed = false;
  const onDestroyed = new Set<() => void>();
  return {
    id,
    send(channel, payload) {
      if (destroyed || socket.readyState !== socket.OPEN) return;
      if (!senderEventAllowed(channel)) return;
      write({ t: "event", channel, payload: rewriteNexFileUrls(payload) });
    },
    isDestroyed: () => destroyed,
    once(_event, listener) {
      onDestroyed.add(listener);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      for (const listener of onDestroyed) listener();
      onDestroyed.clear();
    },
  };
}

const errorText = (error: unknown) =>
  error instanceof Error && error.message ? error.message : "Something went wrong on your Mac";

function frameText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  return Buffer.from(data as ArrayBuffer).toString("utf8");
}

export function createBridge(deps: BridgeDeps): MobileBridge {
  const clients = new Map<WebSocket, Client>();
  const server = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });
  let pinger: NodeJS.Timeout | null = null;

  const write = (socket: WebSocket, text: string) => {
    if (socket.readyState !== socket.OPEN) return;
    if (socket.bufferedAmount > MAX_BUFFERED_BYTES) return void socket.terminate();
    socket.send(text);
  };

  const ping = () => {
    for (const [socket, client] of clients) {
      if (!client.alive) {
        socket.terminate();
        continue;
      }
      client.alive = false;
      socket.ping();
    }
  };

  const syncPinger = () => {
    if (clients.size > 0 && !pinger) pinger = setInterval(ping, PING_MS);
    if (clients.size === 0 && pinger) {
      clearInterval(pinger);
      pinger = null;
    }
  };

  async function call(
    socket: WebSocket,
    client: Client,
    id: number,
    method: string,
    args: unknown[],
    stop: boolean,
  ) {
    const reply = (frame: ServerFrame) => write(socket, serializeFrame(frame));
    if (Object.hasOwn(PHONE_METHODS, method)) {
      return callPhone(client, id, method, args, reply);
    }
    const spec = Object.hasOwn(MOBILE_METHODS, method)
      ? MOBILE_METHODS[method as MobileMethod]
      : null;
    const context = spec && spec.guard !== "none" ? deps.guardContext() : EMPTY_CONTEXT;
    const checked = checkCall(method, args, context);
    if ("error" in checked) return reply({ t: "result", id, ok: false, error: checked.error });
    const channel = stop ? checked.spec.stop : checked.spec.channel;
    if (!channel) return reply({ t: "result", id, ok: false, error: PHONE_UNAVAILABLE });
    try {
      const value = await deps.invoke(channel, { sender: client.sender }, checked.args);
      const sized = method === "readTranscript" ? tailTranscript(value) : value;
      reply({ t: "result", id, ok: true, value: rewriteNexFileUrls(sized ?? null) });
    } catch (error) {
      reply({ t: "result", id, ok: false, error: errorText(error) });
    }
  }

  async function callPhone(
    client: Client,
    id: number,
    method: string,
    args: unknown[],
    reply: (frame: ServerFrame) => void,
  ) {
    const checked = checkPhoneCall(method, args, deps.guardContext());
    if ("error" in checked) return reply({ t: "result", id, ok: false, error: checked.error });
    const run = deps.phone?.[checked.method];
    if (!run) return reply({ t: "result", id, ok: false, error: PHONE_UNAVAILABLE });
    try {
      const value = await run(client.device, checked.args);
      reply({ t: "result", id, ok: true, value: value ?? null });
    } catch (error) {
      reply({ t: "result", id, ok: false, error: errorText(error) });
    }
  }

  // The close handshake takes a moment, and a phone that is going away must not get another call in.
  function closeSoon(socket: WebSocket, client: Client, code: number) {
    client.closing = true;
    client.sender.destroy();
    socket.close(code);
    setTimeout(() => socket.terminate(), CLOSE_GRACE_MS).unref();
    deps.onClientsChanged?.();
  }

  const open = () => [...clients.entries()].filter(([, client]) => !client.closing);

  function receive(socket: WebSocket, client: Client, data: RawData) {
    if (client.closing) return;
    const frame = parseClientFrame(frameText(data));
    if (!frame) return;
    if (frame.t === "call") {
      void call(socket, client, frame.id, frame.method, frame.args, frame.stop);
    } else if (frame.t === "watch") {
      client.watched = new Set(frame.sessionIds);
    } else {
      client.visible = frame.visible;
    }
  }

  function attach(socket: WebSocket, device: MobileDevice) {
    const sender = phoneSender(socket, (frame) => write(socket, serializeFrame(frame)));
    const client: Client = {
      device,
      sender,
      watched: new Set(),
      visible: true,
      alive: true,
      closing: false,
    };
    clients.set(socket, client);
    syncPinger();
    deps.onClientsChanged?.();
    socket.on("pong", () => (client.alive = true));
    socket.on("message", (data) => receive(socket, client, data));
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      clients.delete(socket);
      sender.destroy();
      syncPinger();
      deps.onClientsChanged?.();
    });
  }

  return {
    upgrade(request, socket, head, device) {
      server.handleUpgrade(request, socket, head, (ws) => attach(ws, device));
    },
    publish(channel, payload) {
      let text: string | null = null;
      for (const [socket, client] of open()) {
        if (!eventAllowed(channel, payload, client.watched)) continue;
        text ??= serializeFrame({ t: "event", channel, payload: rewriteNexFileUrls(payload) });
        write(socket, text);
      }
    },
    closeDevice(deviceId) {
      for (const [socket, client] of open()) {
        if (client.device.id === deviceId) closeSoon(socket, client, REVOKED_CLOSE_CODE);
      }
    },
    closeAll() {
      for (const [socket, client] of open()) closeSoon(socket, client, GOING_AWAY_CLOSE_CODE);
    },
    connectedDeviceIds: () => new Set(open().map(([, client]) => client.device.id)),
    visibleDeviceIds: () =>
      new Set(
        open()
          .filter(([, client]) => client.visible)
          .map(([, client]) => client.device.id),
      ),
  };
}
