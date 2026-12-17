import type {
  BlockedPort,
  EnvLogSection,
  TaskEnvService,
  TaskEnvServiceState,
  TaskEnvState,
} from "@native/environments/types";
import type { EnvBannerState, StartingService } from "@/components/environment/env-banner";
import type { ServiceAddress, ServiceState, TaskService } from "@/components/environment/env-menu";
import type { EnvAddress, EnvStartState } from "@/components/environment/env-start-status";
import type { EnvState } from "@/components/task/env-button";
import { formatTook } from "@/lib/environments";

export const START_ENVIRONMENT_MESSAGE =
  "Start this task's environment from this worktree so I can open it, migrated and seeded.";

const IN_PROGRESS: ReadonlySet<TaskEnvServiceState> = new Set(["building", "pulling", "starting"]);

export function envButtonState(env: TaskEnvState | undefined): EnvState | null {
  switch (env?.status) {
    case "starting":
    case "running":
    case "paused":
    case "down":
      return env.status;
    case "failed":
      return "down";
    default:
      return null;
  }
}

const addressLabel = (service: TaskEnvService) =>
  service.url?.replace(/^https?:\/\//, "") ?? service.address ?? service.name;

const VIEWED_DETAIL = "while you view this task";

function viewedAddress(env: TaskEnvState, service: TaskEnvService): EnvAddress | null {
  const port = service.localPort;
  if (!service.url || !port || env.blockedPorts?.some((item) => item.port === port)) return null;
  return { label: `localhost:${port}`, url: `http://localhost:${port}` };
}

const taskAddress = (service: TaskEnvService): EnvAddress | null =>
  service.url ? { label: addressLabel(service), url: service.url } : null;

const mainService = (env: TaskEnvState) => {
  const open = env.services.filter((service) => service.url);
  return open.find((service) => service.main) ?? open[0];
};

export function mainAddress(env: TaskEnvState): EnvAddress | null {
  const main = mainService(env);
  return main ? taskAddress(main) : null;
}

export const envAddresses = (env: TaskEnvState): EnvAddress[] =>
  env.services.flatMap((service) => taskAddress(service) ?? []);

function serviceAddresses(env: TaskEnvState, service: TaskEnvService): ServiceAddress[] {
  const own = taskAddress(service);
  if (!own) return [];
  const viewed = viewedAddress(env, service);
  const local = service.localhostUrl
    ? { label: service.localhostUrl.replace(/^https?:\/\//, ""), url: service.localhostUrl }
    : null;
  const other = viewed ?? local;
  return other ? [own, other] : [own];
}

export function startingSteps(env: TaskEnvState): StartingService[] {
  return [
    ...env.steps.map((step, index): StartingService => ({
      id: `step:${index}`,
      name: step.label,
      state: step.state,
    })),
    ...env.services.map((service): StartingService => ({
      id: `service:${service.name}`,
      name: service.name,
      state:
        service.state === "ready" ? "done" : IN_PROGRESS.has(service.state) ? "running" : "pending",
    })),
  ];
}

export function startProgress(env: TaskEnvState): { step: number; total: number } {
  const steps = startingSteps(env);
  return { step: steps.filter((step) => step.state === "done").length, total: steps.length };
}

function serviceState(env: TaskEnvState, service: TaskEnvService): ServiceState {
  if (env.status === "paused") return "paused";
  if (service.state === "ready") return "up";
  if (service.state === "failed") return "down";
  if (IN_PROGRESS.has(service.state)) return "starting";
  return "paused";
}

export const blockedLabel = (blocked: BlockedPort) =>
  blocked.reason === "denied"
    ? `Port ${blocked.port} needs administrator rights`
    : `Port ${blocked.port} is used by another app`;

export function menuServices(env: TaskEnvState): TaskService[] {
  return env.services.map((service) => {
    const blocked = env.blockedPorts?.find((item) => item.service === service.name);
    const addresses = serviceAddresses(env, service);
    return {
      name: service.name,
      url: service.url ?? undefined,
      ...(addresses.length > 0 ? { addresses } : {}),
      state: serviceState(env, service),
      detail: service.url
        ? addressLabel(service)
        : service.localPort
          ? `localhost:${service.localPort} · ${VIEWED_DETAIL}`
          : service.ports[0]
            ? `:${service.ports[0]} · inside the task`
            : "Inside the task",
      ...(blocked ? { warning: blockedLabel(blocked) } : {}),
    };
  });
}

const listed = (items: readonly string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export function blockedTitle(blocked: readonly BlockedPort[]): string | null {
  if (blocked.length === 0) return null;
  if (blocked.length === 1) return blockedLabel(blocked[0] as BlockedPort);
  const ports = listed(blocked.map((item) => String(item.port)));
  return blocked.every((item) => item.reason === "taken")
    ? `Ports ${ports} are used by other apps`
    : `Ports ${ports} can’t be opened`;
}

export function blockedBanner(blocked: readonly BlockedPort[]): EnvBannerState | null {
  const title = blockedTitle(blocked);
  if (!title) return null;
  return {
    kind: "ports",
    title,
    detail: `Nex takes ${blocked.length === 1 ? "it" : "them"} as soon as ${blocked.length === 1 ? "it’s" : "they’re"} free`,
  };
}

const servicesLabel = (count: number) => `${count} ${count === 1 ? "service" : "services"}`;

export function envButtonLabel(env: TaskEnvState): string {
  const name = mainAddress(env)?.label ?? "Environment";
  const { step, total } = startProgress(env);
  switch (env.status) {
    case "starting":
      return `${name} · starting, ${step} of ${total}`;
    case "running":
      return `${name} · ${servicesLabel(env.services.length)} running`;
    case "paused":
      return `${name} · paused`;
    case "down":
      return `${name} · ${env.down?.service ?? "a service"} stopped`;
    case "failed":
      return `${name} · didn’t start`;
    default:
      return name;
  }
}

export const minutesLabel = (minutes: number) =>
  minutes >= 60 && minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`;

const elapsedLabel = (since: number | undefined, now: number) =>
  since ? formatTook(Math.max(now - since, 0)) : "0s";

export function bannerState(env: TaskEnvState | undefined, now: number): EnvBannerState | null {
  switch (env?.status) {
    case "starting":
      return {
        kind: "starting",
        services: startingSteps(env),
        elapsed: elapsedLabel(env.startedAt, now),
      };
    case "paused":
      return {
        kind: "paused",
        idleFor:
          env.pausedReason === "idle" && env.idleMinutes
            ? minutesLabel(env.idleMinutes)
            : undefined,
      };
    case "down":
      return {
        kind: "down",
        service: env.down?.service ?? "A service",
        code: env.down?.code ?? null,
        error: env.down?.line ?? "",
      };
    case "failed":
      return { kind: "failed", error: env.error ?? "" };
    case "running":
      return blockedBanner(env.blockedPorts ?? []);
    default:
      return null;
  }
}

export function startStatus(env: TaskEnvState | undefined): EnvStartState | null {
  if (!env) return null;
  if (env.status === "starting") return { kind: "starting", ...startProgress(env) };
  if (env.status === "running") {
    return {
      kind: "ready",
      addresses: envAddresses(env),
      readyIn: env.readyMs ? formatTook(env.readyMs) : undefined,
    };
  }
  return null;
}

export function closeEnvironment(env: TaskEnvState | undefined): { address?: string } | undefined {
  if (!env || env.services.every((service) => service.kind === "process")) return undefined;
  const main = mainService(env);
  return { address: main && taskAddress(main)?.label };
}

export const hasContainers = (env: TaskEnvState) =>
  env.services.some((service) => service.kind === "container");

export function envProblemKey(env: TaskEnvState | undefined): string | null {
  if (env?.status === "failed") return `failed:${env.error ?? ""}`;
  if (env?.status === "down" && env.down) return `down:${env.down.service}:${env.down.code}`;
  return null;
}

export const envLogText = (sections: readonly EnvLogSection[]): string =>
  sections
    .map((section) =>
      [`${section.services.join(", ")}: ${section.detail}`, ...section.lines].join("\n"),
    )
    .join("\n\n");
