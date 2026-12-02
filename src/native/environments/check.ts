import { downProject, prepareProject, upProject } from "./compose-engine";
import { buildingService, builtServices, failedBuild, failureReason } from "./compose-plan";
import { awaitServices } from "./compose-ready";
import { slugName } from "./definition";
import { friendlyError } from "./parse";
import { ensureEngine, exclusive, log } from "./service";
import type { EnvCheckInput, EnvCheckService, EnvCheckState } from "./types";

const checks = new Map<string, EnvCheckState>();
const listeners = new Set<(state: EnvCheckState) => void>();

export const checkTaskSlug = (projectName: string) => `check-${slugName(projectName) || "project"}`;

function publish(state: EnvCheckState) {
  checks.set(state.projectPath, state);
  for (const listener of listeners) listener(state);
}

export function onCheckProgress(listener: (state: EnvCheckState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function updateServices(
  projectPath: string,
  names: readonly string[],
  patch: Partial<EnvCheckService>,
) {
  const state = checks.get(projectPath);
  if (!state) return;
  publish({
    ...state,
    services: state.services.map((service) =>
      names.includes(service.name) ? { ...service, ...patch } : service,
    ),
  });
}

function finish(projectPath: string, error?: string) {
  const state = checks.get(projectPath);
  if (!state) return;
  publish({
    ...state,
    phase: error ? "failed" : "done",
    error,
    finishedAt: Date.now(),
    services: state.services.map((service) =>
      error &&
      (service.state === "waiting" ||
        service.state === "building" ||
        service.state === "pulling" ||
        service.state === "starting")
        ? { ...service, state: "skipped", detail: undefined }
        : service,
    ),
  });
}

const brokenSummary = (broken: readonly string[]) =>
  broken.length === 1
    ? `${broken[0]} didn’t start`
    : `${broken.length} services didn’t start: ${broken.join(", ")}`;

const controllers = new Map<string, { controller: AbortController; taskSlug: string }>();

async function runCheck(input: EnvCheckInput, signal: AbortSignal): Promise<void> {
  const { projectPath, projectName, environment } = input;
  const slug = checkTaskSlug(projectName);
  const names = environment.services.map((service) => service.name);
  const report = (targets: readonly string[], patch: Partial<EnvCheckService>) =>
    updateServices(projectPath, targets, patch);
  const reportService: Parameters<typeof awaitServices>[0]["report"] = (targets, patch) =>
    report(targets, {
      ...patch,
      state: patch.state === "exited" ? "ready" : (patch.state as EnvCheckService["state"]),
    });
  try {
    await ensureEngine();
    log(`Checking the environment of ${projectName}`);
    await downProject(slug, log);
    const prepared = await prepareProject(
      { slug, env: environment, projectPath, worktreePath: projectPath },
      log,
    );
    const builds = builtServices(prepared.config);
    const up = await upProject(prepared.args, {
      build: true,
      services: prepared.services,
      log,
      signal,
      onLine: (line) => {
        const step = buildingService(line, builds);
        if (step && names.includes(step.service)) {
          report([step.service], { state: "building", detail: step.step });
        }
      },
    });
    if (signal.aborted) return finish(projectPath, "Stopped");
    if (!up.ok) {
      const failed = failedBuild(up.output, builds);
      const reason = friendlyError(failureReason(up.output));
      if (failed) report([failed], { state: "failed", detail: `didn’t build: ${reason}` });
      return finish(projectPath, failed ? `${failed} didn’t build: ${reason}` : reason);
    }
    const broken = await awaitServices({
      slug,
      env: environment,
      names,
      strict: new Set(),
      webPorts: prepared.webPorts,
      signal,
      report: reportService,
    });
    if (signal.aborted) return finish(projectPath, "Stopped");
    finish(projectPath, broken.length === 0 ? undefined : brokenSummary(broken));
  } catch (error) {
    const message = friendlyError(error instanceof Error ? error.message : String(error));
    log(`Check failed: ${message}`);
    finish(projectPath, message);
  } finally {
    await downProject(slug, log).catch(() => {});
  }
}

export function checkProjectEnvironment(input: EnvCheckInput): EnvCheckState {
  const existing = checks.get(input.projectPath);
  if (existing?.phase === "running") return existing;
  publish({
    projectPath: input.projectPath,
    phase: "running",
    startedAt: Date.now(),
    services: input.environment.services.map((service) => ({
      name: service.name,
      state: "waiting",
    })),
  });
  const controller = new AbortController();
  controllers.set(input.projectPath, { controller, taskSlug: checkTaskSlug(input.projectName) });
  void exclusive(() => runCheck(input, controller.signal)).finally(() =>
    controllers.delete(input.projectPath),
  );
  return checks.get(input.projectPath) as EnvCheckState;
}

export const environmentCheck = (projectPath: string) => checks.get(projectPath) ?? null;

export async function stopProjectCheck(projectPath: string): Promise<void> {
  const running = controllers.get(projectPath);
  if (!running) return;
  running.controller.abort();
  await downProject(running.taskSlug, log).catch(() => {});
}
