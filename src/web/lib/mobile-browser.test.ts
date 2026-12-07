import { describe, expect, it } from "vite-plus/test";
import type { TaskEnvService, TaskEnvState } from "@native/environments/types";
import { previewOpenUrl } from "@native/mobile/preview-paths";
import { phoneServices, splitAddress } from "./mobile-browser";

const service = (name: string, extra: Partial<TaskEnvService>): TaskEnvService => ({
  name,
  state: "ready",
  address: null,
  url: null,
  localhostUrl: null,
  localPort: null,
  main: false,
  ports: [],
  ...extra,
});

const env = (status: TaskEnvState["status"]): TaskEnvState => ({
  sessionId: "s1",
  projectId: "p1",
  slug: "apple-pay",
  status,
  services: [
    service("api", {
      url: "http://api.apple-pay.nex",
      localhostUrl: "http://api.apple-pay.localhost:1375",
    }),
    service("web", {
      main: true,
      url: "http://apple-pay.nex",
      localhostUrl: "http://apple-pay.localhost:1375",
    }),
    service("db", {}),
  ],
  steps: [],
  memoryMb: 0,
  usedGb: 0,
  lastActiveAt: 0,
  idle: false,
});

describe("phone browser", () => {
  it("lists the services you open, the main one first", () => {
    expect(phoneServices(env("running"))).toEqual([
      { key: null, name: "web", address: "apple-pay.nex" },
      { key: "api", name: "api", address: "api.apple-pay.nex" },
    ]);
    expect(phoneServices(env("paused"))).toEqual([]);
    expect(phoneServices(undefined)).toEqual([]);
  });

  it("opens the preview with a ticket on the task's path", () => {
    expect(previewOpenUrl("https://mac.tail.ts.net:8443", "a+b", "s1", "api")).toBe(
      "https://mac.tail.ts.net:8443/__nex/open?ticket=a%2Bb&to=%2Fpreview%2Fs1~api%2F",
    );
  });

  it("splits an address for the bar", () => {
    expect(splitAddress("apple-pay.nex/checkout")).toEqual({
      host: "apple-pay.nex",
      rest: "/checkout",
    });
    expect(splitAddress("apple-pay.nex")).toEqual({ host: "apple-pay.nex", rest: "" });
  });
});
