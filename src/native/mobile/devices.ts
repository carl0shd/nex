import * as settingsRepo from "@native/db/repositories/settings.repo";
import { newToken } from "./auth";
import {
  addDevice,
  dropPush,
  findByToken,
  remove,
  setPush,
  touch,
  type MobileDevice,
  type MobilePush,
} from "./devices-model";

const KEY = "mobile-devices";

export function listDevices(): MobileDevice[] {
  const stored = settingsRepo.get<unknown>(KEY, []);
  return Array.isArray(stored) ? (stored as MobileDevice[]) : [];
}

export function createDevice(name: string): { device: MobileDevice; token: string } {
  const token = newToken();
  const { list, device } = addDevice(listDevices(), name, token, Date.now());
  settingsRepo.set(KEY, list);
  return { device, token };
}

export const deviceForToken = (token: string) => findByToken(listDevices(), token);

export function touchDevice(id: string): boolean {
  const next = touch(listDevices(), id, Date.now());
  if (next) settingsRepo.set(KEY, next);
  return next !== null;
}

export function removeDevice(id: string): void {
  settingsRepo.set(KEY, remove(listDevices(), id));
}

export function setDevicePush(id: string, push: MobilePush | null): void {
  settingsRepo.set(KEY, setPush(listDevices(), id, push));
}

export function dropDevicePush(id: string, endpoint: string): void {
  const next = dropPush(listDevices(), id, endpoint);
  if (next) settingsRepo.set(KEY, next);
}
