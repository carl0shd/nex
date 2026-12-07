import type { DockerContainer } from "./compose-plan";
import { gbFromBytes } from "./parse";

// The environments tick runs every 15 s plus the time `docker stats` takes.
export const ENGINE_FRESH_MS = 20_000;

export interface EngineSnapshot {
  at: number;
  running: boolean;
  containers: readonly DockerContainer[];
  memory: ReadonlyMap<string, number>;
}

export interface EngineUsage {
  containers: number;
  running: number;
  usedGb: number;
}

export function engineUsage(
  snapshot: Pick<EngineSnapshot, "containers" | "memory">,
  projectPrefix: string,
): EngineUsage {
  const bytes = [...snapshot.memory]
    .filter(([name]) => name.startsWith(projectPrefix))
    .reduce((sum, [, value]) => sum + value, 0);
  return {
    containers: snapshot.containers.length,
    running: snapshot.containers.filter((item) => item.state === "running").length,
    usedGb: gbFromBytes(bytes),
  };
}

export const isFresh = (snapshot: EngineSnapshot | null, now: number): boolean =>
  snapshot !== null && now - snapshot.at >= 0 && now - snapshot.at < ENGINE_FRESH_MS;

let latest: EngineSnapshot | null = null;
let epoch = 0;

export const engineEpoch = () => epoch;

export function recordEngine(
  since: number,
  running: boolean,
  containers: readonly DockerContainer[] = [],
  memory: ReadonlyMap<string, number> = new Map(),
): void {
  if (since !== epoch) return;
  latest = { at: Date.now(), running, containers, memory };
}

export const freshEngine = (now = Date.now()) => (isFresh(latest, now) ? latest : null);

export function forgetEngine(): void {
  epoch++;
  latest = null;
}
