import net from "net";
import type { ProjectEnvironment } from "@native/db/types";
import { lastLogLine, projectStates, publishedPort } from "./compose-engine";
import { composeContainer, type ComposeState } from "./compose-plan";
import { webPort } from "./definition";
import { dockerRun } from "./docker";
import { friendlyError } from "./parse";
import { log } from "./service";
import type { EnvCheckService, TaskEnvService } from "./types";

const READY_POLL_MS = 1_000;
const APP_READY_MS = 6 * 60_000;
const STRICT_READY_MS = 20 * 60_000;
const PORT_GRACE_MS = 60_000;
const PROBE_MS = 2_000;
const READY_COMMAND_MS = 15_000;

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

// Colima's port forwarding accepts the connection before anything listens inside, so only a reply counts.
function answers(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(PROBE_MS, () => done(false));
    socket.once("connect", () => socket.write("HEAD / HTTP/1.0\r\n\r\n"));
    socket.once("data", () => done(true));
    socket.once("end", () => done(false));
    socket.once("error", () => done(false));
  });
}

async function serviceAnswers(slug: string, service: string, port: number): Promise<boolean> {
  const published = await publishedPort(composeContainer(slug, service), port);
  return published ? answers(published.host, published.port) : false;
}

async function readyCommandPasses(slug: string, service: string, command: readonly string[]) {
  const result = await dockerRun(["exec", composeContainer(slug, service), ...command], {
    timeoutMs: READY_COMMAND_MS,
  });
  return result.code === 0;
}

type Readiness = "waiting" | "ready" | "soft";

async function readiness(
  slug: string,
  env: ProjectEnvironment,
  ports: Readonly<Record<string, number>>,
  name: string,
  state: ComposeState,
  strict: boolean,
  elapsed: number,
): Promise<Readiness> {
  const def = env.services.find((service) => service.name === name);
  if (state.health === "healthy") return "ready";
  if (state.health === "starting" || state.health === "unhealthy") return "waiting";
  if (def?.ready?.command?.length) {
    return (await readyCommandPasses(slug, name, def.ready.command)) ? "ready" : "waiting";
  }
  const port = ports[name] ?? (def ? webPort(def) : undefined);
  if (strict || port === undefined) return "ready";
  if (await serviceAnswers(slug, name, port)) return "ready";
  return elapsed > PORT_GRACE_MS ? "soft" : "waiting";
}

export interface AwaitServices {
  slug: string;
  env: ProjectEnvironment;
  names: readonly string[];
  strict: ReadonlySet<string>;
  webPorts?: Readonly<Record<string, number>>;
  signal: AbortSignal;
  report: (
    names: readonly string[],
    patch: Partial<Pick<TaskEnvService, "state" | "detail">> & Pick<EnvCheckService, "silent">,
  ) => void;
  onExited?: (name: string) => void;
  afterReady?: (name: string) => Promise<void>;
}

export async function awaitServices(options: AwaitServices): Promise<string[]> {
  const { slug, env, strict, signal, report } = options;
  const pending = new Set(options.names);
  const broken: string[] = [];
  const startedAt = Date.now();
  const fail = (name: string, detail: string) => {
    log(`Failed: ${name} ${detail}`);
    report([name], { state: "failed", detail });
    broken.push(name);
    pending.delete(name);
  };
  while (pending.size > 0 && !signal.aborted) {
    const states = new Map((await projectStates(slug)).map((item) => [item.service, item]));
    const elapsed = Date.now() - startedAt;
    for (const name of [...pending]) {
      const state = states.get(name);
      const limit = strict.has(name) ? STRICT_READY_MS : APP_READY_MS;
      if (!state || state.state === "created") {
        if (elapsed > limit) fail(name, "didn’t start");
        continue;
      }
      if (state.state === "exited" || state.state === "dead") {
        if (state.exitCode === 0) {
          pending.delete(name);
          options.onExited?.(name);
          report([name], { state: "exited", detail: "Finished" });
          continue;
        }
        const line = await lastLogLine(composeContainer(slug, name));
        fail(name, `exited with code ${state.exitCode}${line ? `: ${line}` : ""}`);
        continue;
      }
      if (state.state !== "running") continue;
      const status = await readiness(
        slug,
        env,
        options.webPorts ?? {},
        name,
        state,
        strict.has(name),
        elapsed,
      );
      if (status === "waiting") {
        report([name], { state: "starting", detail: "Running, waiting until it answers" });
        if (elapsed > limit) fail(name, `didn’t become ready in ${Math.round(limit / 60_000)} min`);
        continue;
      }
      pending.delete(name);
      try {
        await options.afterReady?.(name);
      } catch (error) {
        fail(name, friendlyError(error instanceof Error ? error.message : String(error)));
        continue;
      }
      const def = env.services.find((service) => service.name === name);
      const web = options.webPorts?.[name] ?? (def ? webPort(def) : undefined);
      report([name], {
        state: "ready",
        silent: status === "soft",
        detail:
          status === "soft" && web !== undefined
            ? `Running, not answering on port ${web} yet`
            : `Ready in ${Math.round((Date.now() - startedAt) / 100) / 10}s`,
      });
    }
    if (pending.size > 0) await sleep(READY_POLL_MS, signal);
  }
  return broken;
}
