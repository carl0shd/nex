import { describe, expect, it } from "vite-plus/test";
import {
  addDevice,
  deviceNameFromAgent,
  dropPush,
  findByToken,
  remove,
  setPush,
  touch,
  TOUCH_EVERY_MS,
} from "./devices-model";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";

describe("phone devices", () => {
  it("adds a device storing only the token's hash", () => {
    const { list, device } = addDevice([], "iPhone", "secret-token", 1000);
    expect(list).toEqual([device]);
    expect(device.tokenHash).not.toContain("secret-token");
    expect(device.createdAt).toBe(1000);
    expect(device.lastSeenAt).toBe(1000);
  });

  it("finds a device by its token", () => {
    const first = addDevice([], "iPhone", "one", 0);
    const second = addDevice(first.list, "iPad", "two", 0);
    expect(findByToken(second.list, "two")?.id).toBe(second.device.id);
    expect(findByToken(second.list, "one")?.id).toBe(first.device.id);
    expect(findByToken(second.list, "three")).toBeNull();
  });

  it("removes a device", () => {
    const { list, device } = addDevice([], "iPhone", "one", 0);
    expect(remove(list, device.id)).toEqual([]);
    expect(findByToken(remove(list, device.id), "one")).toBeNull();
  });

  it("writes last seen at most once a minute", () => {
    const { list, device } = addDevice([], "iPhone", "one", 0);
    expect(touch(list, device.id, TOUCH_EVERY_MS - 1)).toBeNull();
    expect(touch(list, device.id, TOUCH_EVERY_MS)?.[0].lastSeenAt).toBe(TOUCH_EVERY_MS);
    expect(touch(list, "missing", TOUCH_EVERY_MS * 5)).toBeNull();
  });

  it("names a device from its browser and numbers repeats", () => {
    expect(deviceNameFromAgent(IPHONE, [])).toBe("iPhone");
    expect(deviceNameFromAgent(IPHONE, ["iPhone"])).toBe("iPhone 2");
    expect(deviceNameFromAgent(IPHONE, ["iPhone", "iPhone 2"])).toBe("iPhone 3");
    expect(deviceNameFromAgent(ANDROID, [])).toBe("Android phone");
    expect(deviceNameFromAgent("curl/8.7.1", [])).toBe("Phone");
  });

  it("caps names at 40 characters", () => {
    expect(addDevice([], "x".repeat(60), "t", 0).device.name).toHaveLength(40);
  });

  it("keeps one push subscription per device and drops only the one refused", () => {
    const { list, device } = addDevice([], "iPhone", "one", 0);
    const old = { endpoint: "https://web.push.apple.com/old", keys: { p256dh: "k", auth: "a" } };
    const fresh = { ...old, endpoint: "https://web.push.apple.com/new" };
    const subscribed = setPush(list, device.id, old);
    expect(subscribed[0]?.push).toEqual(old);
    const renewed = setPush(subscribed, device.id, fresh);
    expect(dropPush(renewed, device.id, old.endpoint)).toBeNull();
    expect(dropPush(renewed, device.id, fresh.endpoint)?.[0]).not.toHaveProperty("push");
    expect(setPush(renewed, device.id, null)[0]).not.toHaveProperty("push");
  });

  it("keeps one subscription on one device", () => {
    const first = addDevice([], "iPhone", "one", 1000);
    const second = addDevice(first.list, "iPhone 2", "two", 2000);
    const push = { endpoint: "https://web.push.apple.com/same", keys: { p256dh: "k", auth: "a" } };
    const old = setPush(second.list, first.device.id, push);
    const moved = setPush(old, second.device.id, push);
    expect(moved[0]).not.toHaveProperty("push");
    expect(moved[1]?.push).toEqual(push);
  });
});
