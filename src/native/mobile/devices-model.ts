import { randomBytes } from "crypto";
import { hashToken, sameHash } from "./auth";

export interface MobilePush {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface MobileDevice {
  id: string;
  name: string;
  tokenHash: string;
  createdAt: number;
  lastSeenAt: number;
  push?: MobilePush;
}

export const TOUCH_EVERY_MS = 60_000;
export const DEVICE_NAME_MAX = 40;

export function addDevice(
  list: readonly MobileDevice[],
  name: string,
  token: string,
  now: number,
): { list: MobileDevice[]; device: MobileDevice } {
  const device: MobileDevice = {
    id: randomBytes(8).toString("hex"),
    name: name.slice(0, DEVICE_NAME_MAX),
    tokenHash: hashToken(token),
    createdAt: now,
    lastSeenAt: now,
  };
  return { list: [...list, device], device };
}

// Every row is compared, so the time taken doesn't tell which one matched.
export function findByToken(list: readonly MobileDevice[], token: string): MobileDevice | null {
  const hash = hashToken(token);
  let found: MobileDevice | null = null;
  for (const device of list) if (sameHash(device.tokenHash, hash)) found = device;
  return found;
}

export function touch(
  list: readonly MobileDevice[],
  id: string,
  now: number,
): MobileDevice[] | null {
  const device = list.find((item) => item.id === id);
  if (!device || now - device.lastSeenAt < TOUCH_EVERY_MS) return null;
  return list.map((item) => (item.id === id ? { ...item, lastSeenAt: now } : item));
}

export const remove = (list: readonly MobileDevice[], id: string) =>
  list.filter((device) => device.id !== id);

function withoutPush(device: MobileDevice): MobileDevice {
  const next = { ...device };
  delete next.push;
  return next;
}

// A phone paired again keeps its browser's subscription, so the old record must let go of it.
export function setPush(
  list: readonly MobileDevice[],
  id: string,
  push: MobilePush | null,
): MobileDevice[] {
  return list.map((device) => {
    if (device.id === id) return push ? { ...device, push } : withoutPush(device);
    return push && device.push?.endpoint === push.endpoint ? withoutPush(device) : device;
  });
}

// A newer subscription may have replaced the one the push service refused.
export function dropPush(
  list: readonly MobileDevice[],
  id: string,
  endpoint: string,
): MobileDevice[] | null {
  const device = list.find((item) => item.id === id);
  if (device?.push?.endpoint !== endpoint) return null;
  return setPush(list, id, null);
}

function kindFromAgent(userAgent: string): string {
  if (/iPhone/i.test(userAgent)) return "iPhone";
  if (/iPad/i.test(userAgent)) return "iPad";
  if (/Android/i.test(userAgent))
    return /Mobile/i.test(userAgent) ? "Android phone" : "Android tablet";
  return "Phone";
}

export function deviceNameFromAgent(userAgent: string, existing: readonly string[]): string {
  const base = kindFromAgent(userAgent);
  const taken = new Set(existing);
  if (!taken.has(base)) return base;
  for (let number = 2; ; number++) {
    const name = `${base} ${number}`;
    if (!taken.has(name)) return name.slice(0, DEVICE_NAME_MAX);
  }
}
