export type TailscaleState = "running" | "signedOut" | "stopped";

export interface TailscaleStatus {
  state: TailscaleState;
  dnsName: string | null;
  hostName: string | null;
}

export type ServeDecision = "ours" | "stale" | "busy" | "free" | "unreadable";

const STOPPED: TailscaleStatus = { state: "stopped", dnsName: null, hostName: null };
const SIGNED_OUT = new Set(["NeedsLogin", "NeedsMachineAuth"]);

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : null;

export function parseStatus(text: string): TailscaleStatus {
  const status = parseJson(text);
  const backend = status?.BackendState;
  if (typeof backend !== "string") return STOPPED;
  if (SIGNED_OUT.has(backend)) return { ...STOPPED, state: "signedOut" };
  if (backend !== "Running") return STOPPED;
  const raw = record(status?.Self)?.DNSName;
  const dnsName = typeof raw === "string" && raw ? raw.replace(/\.$/, "").toLowerCase() : null;
  return { state: "running", dnsName, hostName: dnsName ? dnsName.split(".")[0] : null };
}

export const serveArgs = (httpsPort: number, target: string) => [
  "serve",
  "--bg",
  `--https=${httpsPort}`,
  target,
];

export const serveOffArgs = (httpsPort: number) => ["serve", `--https=${httpsPort}`, "off"];

export function servedTarget(config: Record<string, unknown>, host: string, httpsPort: number) {
  const site = record(record(config.Web)?.[`${host}:${httpsPort}`]);
  const proxy = record(record(site?.Handlers)?.["/"])?.Proxy;
  return typeof proxy === "string" ? proxy : null;
}

export function serveDecision(
  statusText: string,
  {
    host,
    httpsPort,
    target,
    ownTargets,
  }: {
    host: string;
    httpsPort: number;
    target: string;
    ownTargets: readonly string[];
  },
): ServeDecision {
  const config = statusText.trim() ? parseJson(statusText) : {};
  if (!config) return "unreadable";
  const served = servedTarget(config, host, httpsPort);
  if (served === target) return "ours";
  if (served && ownTargets.includes(served)) return "stale";
  const taken = served !== null || record(config.TCP)?.[String(httpsPort)] !== undefined;
  return taken ? "busy" : "free";
}

export const serveEnableUrl = (output: string) =>
  /https:\/\/login\.tailscale\.com\/[^\s"'<>]+/.exec(output)?.[0] ?? null;
