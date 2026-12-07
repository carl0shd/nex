import type { McpServer } from "@native/agents/mcp-servers";
import type { TaskEnvState } from "@native/environments/types";
import type { DotTone } from "@/components/atoms/status-dot";
import { mainAddress, startProgress } from "@/lib/task-environment";
import { uptime } from "@/lib/uptime";
import { formatUsd } from "@/lib/usage";

export interface EnvChipLabel {
  tone: DotTone;
  host: string;
  detail: string;
}

const servicesLabel = (count: number) => `${count} ${count === 1 ? "service" : "services"}`;

export function envChipLabel(env: TaskEnvState): EnvChipLabel | null {
  const host = mainAddress(env)?.label ?? "Environment";
  switch (env.status) {
    case "running":
      return { tone: "green", host, detail: servicesLabel(env.services.length) };
    case "starting": {
      const { step, total } = startProgress(env);
      return { tone: "orange", host, detail: `starting, ${step} of ${total}` };
    }
    case "queued":
      return { tone: "orange", host, detail: "waiting for room" };
    case "paused":
      return { tone: "idle", host, detail: "paused" };
    case "down":
      return { tone: "red", host, detail: `${env.down?.service ?? "a service"} stopped` };
    case "failed":
      return { tone: "red", host, detail: "didn’t start" };
    default:
      return null;
  }
}

export type ConnectorState = "connected" | "connecting" | "sign-in" | "reconnect" | "off";

export function connectorState(server: Pick<McpServer, "status">): ConnectorState {
  switch (server.status) {
    case "connected":
      return "connected";
    case "pending":
      return "connecting";
    case "needs-auth":
      return "sign-in";
    case "failed":
      return "reconnect";
    case "disabled":
      return "off";
  }
}

const CONNECTOR_ORDER: readonly ConnectorState[] = [
  "connected",
  "connecting",
  "reconnect",
  "sign-in",
  "off",
];

export function sortConnectors<T extends { state: ConnectorState }>(connectors: readonly T[]): T[] {
  return connectors.toSorted(
    (a, b) => CONNECTOR_ORDER.indexOf(a.state) - CONNECTOR_ORDER.indexOf(b.state),
  );
}

export const connectorsLabel = (count: number) =>
  count === 1 ? "1 connector" : `${count} connectors`;

export function needsAttention(servers: readonly Pick<McpServer, "status">[]): boolean {
  return servers.some((server) => {
    const state = connectorState(server);
    return state === "sign-in" || state === "reconnect";
  });
}

export function stripSummary(cost: number | null, startedAt: number, now: number): string {
  const age = Number.isFinite(startedAt) ? uptime(startedAt, now) : null;
  return [cost === null ? null : formatUsd(cost), age].filter(Boolean).join(" · ");
}

export function sqliteTime(value: string): number {
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
}
