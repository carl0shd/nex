import type { UnpushedCount } from "@native/git/ship-args";
import type { TaskEnvState } from "@native/environments/types";
import type { DotTone } from "@/components/atoms/status-dot";

export interface EnvControls {
  label: string;
  tone: DotTone;
  start: boolean;
  pause: boolean;
  resume: boolean;
  restart: boolean;
  services: string[];
}

const controls = (
  label: string,
  tone: DotTone,
  can: Partial<Pick<EnvControls, "start" | "pause" | "resume" | "restart">>,
  services: string[] = [],
): EnvControls => ({
  label,
  tone,
  start: false,
  pause: false,
  resume: false,
  restart: false,
  ...can,
  services,
});

export function envControls(
  env: TaskEnvState | undefined,
  { off, configured }: { off: boolean; configured: boolean },
): EnvControls | null {
  if (!env || env.status === "none") {
    if (off) return controls("Off", "idle", { start: true });
    return configured ? controls("Not started", "idle", { start: true }) : null;
  }
  const services = env.services.map((service) => service.name);
  switch (env.status) {
    case "running":
      return controls("Running", "green", { pause: true, restart: true }, services);
    case "starting":
      return controls("Starting", "orange", { pause: true });
    case "queued":
      return controls("Waiting for room", "idle", { pause: true });
    case "paused":
      return controls("Paused", "idle", { resume: true });
    case "down":
      return controls(
        `${env.down?.service ?? "A service"} stopped`,
        "red",
        { pause: true, restart: true },
        services,
      );
    case "failed":
      return controls("Didn’t start", "red", { resume: true });
    default:
      return null;
  }
}

export function commitsLabel(count: UnpushedCount | null): string | null {
  if (!count) return null;
  if (count.commits === 0) return count.onOrigin ? "Pushed" : null;
  return `${count.commits} ${count.commits === 1 ? "commit" : "commits"}`;
}

export const commandsLabel = (names: readonly string[]) => names.join(", ");
