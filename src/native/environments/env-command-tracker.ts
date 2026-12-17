import { applyEnvCommandEvent, endRunningSteps, type EnvCommandStep } from "./env-commands";

const steps = new Map<string, readonly EnvCommandStep[]>();
const listeners = new Set<(sessionId: string, finished: boolean) => void>();

export function trackEnvCommands(sessionId: string, event: Record<string, unknown>): void {
  const current = steps.get(sessionId) ?? [];
  const next = applyEnvCommandEvent(current, event);
  if (next === current) return;
  steps.set(sessionId, next);
  const finished = next.some(
    (step) =>
      step.state !== "running" && current.find((old) => old.id === step.id)?.state === "running",
  );
  for (const listener of listeners) listener(sessionId, finished);
}

export function endEnvCommands(sessionId: string): void {
  const current = steps.get(sessionId);
  if (!current) return;
  steps.set(sessionId, endRunningSteps(current));
  for (const listener of listeners) listener(sessionId, true);
}

export const envCommandSteps = (sessionId: string): readonly EnvCommandStep[] =>
  steps.get(sessionId) ?? [];

export function onEnvCommands(
  listener: (sessionId: string, finished: boolean) => void,
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
