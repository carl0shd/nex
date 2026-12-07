import { existsSync } from "fs";
import { run } from "@native/environments/cli";
import { whichBinary } from "@native/which";
import {
  parseStatus,
  serveArgs,
  serveDecision,
  serveEnableUrl,
  serveOffArgs,
  type TailscaleStatus,
} from "./tailscale-parse";

const APP_CLI = "/Applications/Tailscale.app/Contents/MacOS/Tailscale";
const STATUS_TIMEOUT_MS = 5_000;
const SERVE_TIMEOUT_MS = 15_000;

export type ServeResult = "ok" | "busy" | "failed" | { needsHttps: string };

export function findTailscale(): string | null {
  if (existsSync(APP_CLI)) return APP_CLI;
  return whichBinary("tailscale");
}

export async function tailscaleStatus(bin: string): Promise<TailscaleStatus> {
  const result = await run(bin, ["status", "--json"], { timeoutMs: STATUS_TIMEOUT_MS });
  return parseStatus(result.stdout);
}

// Without HTTPS certificates on the tailnet `serve` prints an approval link and waits for it.
async function serve(bin: string, args: string[]): Promise<ServeResult> {
  const stop = new AbortController();
  let enableUrl: string | null = null;
  const result = await run(bin, args, {
    timeoutMs: SERVE_TIMEOUT_MS,
    signal: stop.signal,
    onLine: (line) => {
      enableUrl ??= serveEnableUrl(line);
      if (enableUrl) stop.abort();
    },
  });
  enableUrl ??= serveEnableUrl(`${result.stdout}\n${result.stderr}`);
  if (enableUrl) return { needsHttps: enableUrl };
  return result.code === 0 ? "ok" : "failed";
}

export async function ensureServe(
  bin: string,
  {
    dnsName,
    httpsPort,
    target,
    ownTargets,
  }: {
    dnsName: string;
    httpsPort: number;
    target: string;
    ownTargets: readonly string[];
  },
): Promise<ServeResult> {
  const status = await run(bin, ["serve", "status", "--json"], { timeoutMs: STATUS_TIMEOUT_MS });
  if (status.code !== 0) return "failed";
  const decision = serveDecision(status.stdout, { host: dnsName, httpsPort, target, ownTargets });
  if (decision === "ours") return "ok";
  if (decision === "busy") return "busy";
  if (decision === "unreadable") return "failed";
  if (decision === "stale")
    await run(bin, serveOffArgs(httpsPort), { timeoutMs: STATUS_TIMEOUT_MS });
  return serve(bin, serveArgs(httpsPort, target));
}
