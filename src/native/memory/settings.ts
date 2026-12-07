import * as settingsRepo from "@native/db/repositories/settings.repo";
import type { MemorySettings } from "@native/db/types";

const MEMORY_KEY = "memory";
const WORKSPACES_OFF_KEY = "memory-workspaces-off";
const PROJECTS_OFF_KEY = "memory-projects-off";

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

function turnedOff(key: string): Set<string> {
  try {
    return new Set(settingsRepo.get<string[]>(key, []));
  } catch {
    return new Set();
  }
}

function setTurnedOff(key: string, id: string, off: boolean): void {
  const current = turnedOff(key);
  if (off) current.add(id);
  else current.delete(id);
  settingsRepo.set(key, [...current]);
}

export const workspacesTurnedOff = () => turnedOff(WORKSPACES_OFF_KEY);
export const projectsTurnedOff = () => turnedOff(PROJECTS_OFF_KEY);

export const setWorkspaceTurnedOff = (workspaceId: string, off: boolean) =>
  setTurnedOff(WORKSPACES_OFF_KEY, workspaceId, off);
export const setProjectTurnedOff = (projectId: string, off: boolean) =>
  setTurnedOff(PROJECTS_OFF_KEY, projectId, off);
