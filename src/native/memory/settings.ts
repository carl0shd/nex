import * as settingsRepo from "@native/db/repositories/settings.repo";
import type { MemorySettings } from "@native/db/types";

const MEMORY_KEY = "memory";
const WORKSPACES_OFF_KEY = "memory-workspaces-off";

const DEFAULT_SETTINGS: MemorySettings = {
  enabled: false,
  personal: null,
  version: null,
  ownMemory: true,
};

export function readMemorySettings(): MemorySettings {
  try {
    return { ...DEFAULT_SETTINGS, ...settingsRepo.get<Partial<MemorySettings>>(MEMORY_KEY, {}) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function writeMemorySettings(patch: Partial<MemorySettings>): MemorySettings {
  const next = { ...readMemorySettings(), ...patch };
  settingsRepo.set(MEMORY_KEY, next);
  return next;
}

export function workspacesTurnedOff(): Set<string> {
  try {
    return new Set(settingsRepo.get<string[]>(WORKSPACES_OFF_KEY, []));
  } catch {
    return new Set();
  }
}

export function setWorkspaceTurnedOff(workspaceId: string, off: boolean): void {
  const current = workspacesTurnedOff();
  if (off) current.add(workspaceId);
  else current.delete(workspaceId);
  settingsRepo.set(WORKSPACES_OFF_KEY, [...current]);
}
