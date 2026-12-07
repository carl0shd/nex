import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MobileConnection } from "./connection";

type Listener = (event: { data?: unknown; code?: number }) => void;

class FakeSocket {
  static readonly OPEN = 1;
  static made: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  private listeners = new Map<string, Listener[]>();

  constructor(readonly url: string) {
    FakeSocket.made.push(this);
  }

  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send(frame: string) {
    this.sent.push(frame);
  }

  fire(type: string, event: { data?: unknown; code?: number } = {}) {
    if (type === "open") this.readyState = FakeSocket.OPEN;
    if (type === "close") this.readyState = 3;
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

const windowListeners = new Map<string, () => void>();
const lastSocket = () => FakeSocket.made[FakeSocket.made.length - 1];
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  FakeSocket.made = [];
  windowListeners.clear();
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("location", { protocol: "http:", host: "127.0.0.1:1385" });
  vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => {} });
  vi.stubGlobal("window", {
    addEventListener: (type: string, listener: () => void) => windowListeners.set(type, listener),
  });
  vi.stubGlobal("fetch", async () => ({ status: 200 }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("phone connection", () => {
  it("never sends a call it already gave up on", async () => {
    const connection = new MobileConnection(
      () => {},
      () => {},
    );
    connection.start();
    const failed = connection.call("getSessions", []);
    lastSocket().fire("close", { code: 1006 });
    await expect(failed).rejects.toThrow("Can't reach your Mac");

    windowListeners.get("online")?.();
    await settle();
    lastSocket().fire("open");
    expect(FakeSocket.made).toHaveLength(2);
    expect(lastSocket().sent.some((frame) => frame.includes("getSessions"))).toBe(false);
  });

  it("sends calls made while connecting once the socket opens", async () => {
    const connection = new MobileConnection(
      () => {},
      () => {},
    );
    connection.start();
    const answer = connection.call("getSessions", []);
    lastSocket().fire("open");
    const frame = JSON.parse(lastSocket().sent.find((sent) => sent.includes("getSessions"))!);
    lastSocket().fire("message", {
      data: JSON.stringify({ t: "result", id: frame.id, ok: true, value: [] }),
    });
    await expect(answer).resolves.toEqual([]);
  });

  it("connects again after a revoked phone pairs once more", async () => {
    const revoked = vi.fn();
    const connection = new MobileConnection(() => {}, revoked);
    connection.start();
    lastSocket().fire("open");
    lastSocket().fire("close", { code: 4401 });
    expect(revoked).toHaveBeenCalledOnce();
    connection.restart();
    expect(FakeSocket.made).toHaveLength(2);
  });
});
