import type { EnvironmentStatus } from "@native/environments/types";
import type { SettingsEnvironments } from "@/components/settings/settings-page";
import { blockedTitle } from "@/lib/task-environment";

export type EngineState = "running" | "stopped" | "missing";

export type AddressesState = "registered" | "missing" | "repairing";

export type EnvAction = "repairing" | "opening" | "removing";

export interface EngineView {
  state: EngineState;
  label: string;
  version: string | null;
  canOpen: boolean;
}

export function engineView(status: EnvironmentStatus): EngineView {
  const { engine } = status;
  return {
    state: engine.running ? "running" : engine.installed ? "stopped" : "missing",
    label: engine.label ?? "Docker",
    version: engine.version,
    canOpen: Boolean(engine.app),
  };
}

export function engineDetail(engine: EngineView): string {
  if (engine.state === "running") {
    return engine.version ? `Running · Docker ${engine.version}` : "Running";
  }
  if (engine.state === "stopped") return "Not running";
  return "Install OrbStack or Docker Desktop";
}

export function addressesState(
  status: EnvironmentStatus,
  action: EnvAction | null,
): AddressesState | null {
  if (!status.dns.owned) return null;
  if (action === "repairing") return "repairing";
  return status.dns.registered ? "registered" : "missing";
}

export const addressesDetail = (state: AddressesState) =>
  state === "registered" ? "Each task answers at its own address" : "Asks for your password once";

export function formatTook(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes === 0) return `${seconds}s`;
  const rest = seconds % 60;
  return rest ? `${minutes} min ${rest}s` : `${minutes} min`;
}

export function settingsEnvironments(
  status: EnvironmentStatus,
  action: EnvAction | null,
): SettingsEnvironments {
  const blocked = blockedTitle(status.blockedPorts);
  return {
    engine: engineView(status),
    addresses: addressesState(status, action),
    running: status.usage.running,
    opening: action === "opening",
    ...(blocked ? { blocked } : {}),
    legacyMachine: status.legacyMachine,
    removingLegacy: action === "removing",
  };
}
