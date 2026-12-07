import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import type { Server } from "http";
import { WebSocket } from "ws";
import { IPC } from "@native/ipc/channels";
import type { IpcCallEvent } from "@native/ipc/registry";
import { deviceCookieName, newToken } from "./auth";
import { createBridge, REVOKED_CLOSE_CODE, type MobileBridge } from "./bridge";
import { addDevice, findByToken, type MobileDevice } from "./devices-model";
import { appHosts, appOrigins } from "./hosts";
import { createMobileServer, listenLoopback } from "./server";

let devices: MobileDevice[] = [];
let server: Server;
let port: number;
let bridge: MobileBridge;
const calls: { channel: string; args: readonly unknown[]; senderId: number }[] = [];
const senders: IpcCallEvent["sender"][] = [];
const phoneCalls: { method: string; deviceId: string; args: readonly unknown[] }[] = [];

const options = () => ({ port, dnsName: null, servePort: 443 });
const origin = () => `http://127.0.0.1:${port}`;

async function invoke(channel: string, event: IpcCallEvent, args: readonly unknown[]) {
  calls.push({ channel, args, senderId: event.sender.id });
  if (channel === IPC.SESSION_GET_ALL) {
    return [{ id: "s1", image: "nex-file:///Users/me/nex/a b.png" }];
  }
  if (channel === IPC.TRANSCRIPT_WATCH_START) {
    senders.push(event.sender);
    return undefined;
  }
  if (channel === IPC.AGENT_STATES) throw new Error("Agents aren't ready");
  return null;
}

function pairedCookie(): string {
  const token = newToken();
  devices = addDevice(devices, "iPhone", token, Date.now()).list;
  return `${deviceCookieName()}=${token}`;
}

interface Phone {
  socket: WebSocket;
  frames: Record<string, unknown>[];
  call(method: string, args?: unknown[], extra?: Record<string, unknown>): Promise<unknown>;
  next(predicate: (frame: Record<string, unknown>) => boolean): Promise<Record<string, unknown>>;
  closed: Promise<number>;
}

let nextId = 1;

function connectPhone(cookie: string): Promise<Phone> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
    headers: { Cookie: cookie, Origin: origin() },
  });
  const frames: Record<string, unknown>[] = [];
  const waiters: {
    predicate: (frame: Record<string, unknown>) => boolean;
    resolve: (frame: Record<string, unknown>) => void;
  }[] = [];
  socket.on("message", (data) => {
    const frame = JSON.parse(String(data)) as Record<string, unknown>;
    frames.push(frame);
    for (const waiter of [...waiters]) {
      if (!waiter.predicate(frame)) continue;
      waiters.splice(waiters.indexOf(waiter), 1);
      waiter.resolve(frame);
    }
  });
  const next = (predicate: (frame: Record<string, unknown>) => boolean) =>
    new Promise<Record<string, unknown>>((resolve) => {
      const found = frames.find(predicate);
      if (found) resolve(found);
      else waiters.push({ predicate, resolve });
    });
  const closed = new Promise<number>((resolve) => socket.on("close", (code) => resolve(code)));
  const phone: Phone = {
    socket,
    frames,
    next,
    closed,
    call(method, args = [], extra = {}) {
      const id = nextId++;
      socket.send(JSON.stringify({ t: "call", id, method, args, ...extra }));
      return next((frame) => frame.t === "result" && frame.id === id);
    },
  };
  return new Promise((resolve, reject) => {
    socket.once("open", () => resolve(phone));
    socket.once("error", reject);
  });
}

beforeAll(async () => {
  bridge = createBridge({
    invoke,
    guardContext: () => ({
      sessionIds: new Set(["s1"]),
      terminalIds: new Set(["t1"]),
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
    }),
    phone: {
      mobilePreviewTicket: async (device, args) => {
        phoneCalls.push({ method: "mobilePreviewTicket", deviceId: device.id, args });
        return { ticket: "t1" };
      },
      mobileBrowserFrame: async (device, args) => {
        phoneCalls.push({ method: "mobileBrowserFrame", deviceId: device.id, args });
        return null;
      },
      mobilePushKey: async () => "public-key",
      mobilePushSubscribe: async (device, args) => {
        phoneCalls.push({ method: "mobilePushSubscribe", deviceId: device.id, args });
      },
      mobilePushUnsubscribe: async () => {},
    },
  });
  server = createMobileServer({
    origins: () => appOrigins(options()),
    hosts: () => appHosts(options()),
    dnsName: () => null,
    hostName: () => "carlos-mbp",
    pair: () => ({ error: "closed" }),
    deviceFor: (token) => findByToken(devices, token),
    touch: () => {},
    forget: () => {},
    staticFile: () => null,
    onUpgrade: (request, socket, head, device) => bridge.upgrade(request, socket, head, device),
  });
  port = await listenLoopback(server, [0]);
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => {
  devices = [];
  calls.length = 0;
  senders.length = 0;
});

describe("phone bridge", () => {
  it("answers an allowlisted call and rewrites Nex file addresses", async () => {
    const phone = await connectPhone(pairedCookie());
    const result = await phone.call("getSessions");
    expect(result).toMatchObject({
      ok: true,
      value: [{ id: "s1", image: "/nex-file/Users/me/nex/a%20b.png" }],
    });
    expect(calls.at(-1)?.senderId).toBeLessThan(0);
    phone.socket.close();
    await phone.closed;
  });

  it("runs phone-only methods for the phone that asked, on known tasks only", async () => {
    const phone = await connectPhone(pairedCookie());
    expect(await phone.call("mobilePreviewTicket", ["s1"])).toMatchObject({
      ok: true,
      value: { ticket: "t1" },
    });
    expect(phoneCalls.at(-1)).toEqual({
      method: "mobilePreviewTicket",
      deviceId: devices.at(-1)?.id,
      args: ["s1"],
    });
    const before = phoneCalls.length;
    expect(await phone.call("mobileBrowserFrame", ["s9"])).toMatchObject({ ok: false });
    expect(phoneCalls.length).toBe(before);
    expect(calls.some((call) => call.channel.includes("mobile"))).toBe(false);
    phone.socket.close();
  });

  it("stores a push subscription for the phone that sent it, and only a real one", async () => {
    const phone = await connectPhone(pairedCookie());
    expect(await phone.call("mobilePushKey")).toMatchObject({ ok: true, value: "public-key" });
    const push = {
      endpoint: "https://web.push.apple.com/abc",
      keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) },
    };
    expect(await phone.call("mobilePushSubscribe", [push])).toMatchObject({ ok: true });
    expect(phoneCalls.at(-1)).toEqual({
      method: "mobilePushSubscribe",
      deviceId: devices.at(-1)?.id,
      args: [push],
    });
    const before = phoneCalls.length;
    const local = { ...push, endpoint: "https://127.0.0.1/abc" };
    expect(await phone.call("mobilePushSubscribe", [local])).toMatchObject({ ok: false });
    expect(phoneCalls.length).toBe(before);
    phone.socket.close();
  });

  it("refuses names off the list and ids Nex doesn't know", async () => {
    const phone = await connectPhone(pairedCookie());
    expect(await phone.call("ptyWrite", ["t1", "rm -rf ~\n"])).toMatchObject({
      ok: false,
      error: "Not available on the phone",
    });
    expect(await phone.call("getTerminalsBySession", ["other"])).toMatchObject({ ok: false });
    expect(await phone.call("getSetting", ["mobile-devices", []])).toMatchObject({ ok: false });
    expect(await phone.call("agentStates")).toMatchObject({
      ok: false,
      error: "Agents aren't ready",
    });
    expect(calls.map((call) => call.channel)).toEqual([IPC.AGENT_STATES]);
    phone.socket.close();
    await phone.closed;
  });

  it("starts and stops watchers and forwards only their events", async () => {
    const phone = await connectPhone(pairedCookie());
    await phone.call("watchTranscript", ["t1"]);
    await phone.call("watchTranscript", ["t1"], { stop: true });
    expect(calls.map((call) => call.channel)).toEqual([
      IPC.TRANSCRIPT_WATCH_START,
      IPC.TRANSCRIPT_WATCH_STOP,
    ]);
    senders[0].send(IPC.GIT_CLONE_PROGRESS, { percent: 1 });
    senders[0].send(IPC.TRANSCRIPT_CHANGED, { terminalId: "t1" });
    const event = await phone.next((frame) => frame.t === "event");
    expect(event).toEqual({
      t: "event",
      channel: IPC.TRANSCRIPT_CHANGED,
      payload: { terminalId: "t1" },
    });
    phone.socket.close();
    await phone.closed;
  });

  it("publishes shared events by the phone's watched sessions", async () => {
    const phone = await connectPhone(pairedCookie());
    phone.socket.send(JSON.stringify({ t: "watch", sessionIds: ["s1"] }));
    await phone.call("agentStates");
    bridge.publish(IPC.PTY_DATA, { id: "t1", data: "secret" });
    bridge.publish(IPC.AGENT_EVENT, { sessionId: "s2", event: {} });
    bridge.publish(IPC.AGENT_EVENT, { sessionId: "s1", event: { type: "result" } });
    const event = await phone.next((frame) => frame.t === "event");
    expect(event).toMatchObject({ channel: IPC.AGENT_EVENT, payload: { sessionId: "s1" } });
    expect(phone.frames.filter((frame) => frame.t === "event")).toHaveLength(1);
    phone.socket.close();
    await phone.closed;
  });

  it("tells a phone apart while it's connected and runs cleanup when it leaves", async () => {
    const phone = await connectPhone(pairedCookie());
    await phone.call("watchTranscript", ["t1"]);
    expect(bridge.connectedDeviceIds().has(devices[0].id)).toBe(true);
    let cleaned = false;
    senders[0].once("destroyed", () => (cleaned = true));
    phone.socket.close();
    await phone.closed;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(cleaned).toBe(true);
    expect(senders[0].isDestroyed()).toBe(true);
    expect(bridge.connectedDeviceIds().size).toBe(0);
  });

  it("closes a revoked phone with its own code", async () => {
    const phone = await connectPhone(pairedCookie());
    bridge.closeDevice(devices[0].id);
    expect(bridge.connectedDeviceIds().size).toBe(0);
    phone.socket.send(JSON.stringify({ t: "call", id: nextId++, method: "getSessions", args: [] }));
    expect(await phone.closed).toBe(REVOKED_CLOSE_CODE);
    expect(calls).toHaveLength(0);
  });

  it("lets the server stop while a phone is connected", async () => {
    const other = createMobileServer({
      origins: () => appOrigins({ port: otherPort, dnsName: null, servePort: 443 }),
      hosts: () => appHosts({ port: otherPort, dnsName: null, servePort: 443 }),
      dnsName: () => null,
      hostName: () => null,
      pair: () => ({ error: "closed" }),
      deviceFor: (token) => findByToken(devices, token),
      touch: () => {},
      forget: () => {},
      staticFile: () => null,
      onUpgrade: (request, socket, head, device) => bridge.upgrade(request, socket, head, device),
    });
    let otherPort = 0;
    otherPort = await listenLoopback(other, [0]);
    const socket = new WebSocket(`ws://127.0.0.1:${otherPort}/ws`, {
      headers: { Cookie: pairedCookie(), Origin: `http://127.0.0.1:${otherPort}` },
    });
    await new Promise((resolve) => socket.once("open", resolve));
    const closed = new Promise<number>((resolve) => socket.on("close", resolve));
    bridge.closeAll();
    await new Promise<void>((resolve) => other.close(() => resolve()));
    expect(await closed).toBe(1001);
  });
});
