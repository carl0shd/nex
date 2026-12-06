const latestNotes = new Map<string, string>();
const generations = new Map<string, number>();
const reloaders = new Map<string, Set<() => void>>();

export const cachedNotes = (sessionId: string) => latestNotes.get(sessionId);

export const notesGeneration = (sessionId: string) => generations.get(sessionId) ?? 0;

export function rememberNotes(sessionId: string, markdown: string): void {
  latestNotes.set(sessionId, markdown);
}

export function reloadSessionNotes(sessionId: string): void {
  latestNotes.delete(sessionId);
  generations.set(sessionId, notesGeneration(sessionId) + 1);
  for (const reload of reloaders.get(sessionId) ?? []) reload();
}

export function onNotesReload(sessionId: string, reload: () => void): () => void {
  const listeners = reloaders.get(sessionId) ?? new Set();
  listeners.add(reload);
  reloaders.set(sessionId, listeners);
  return () => {
    listeners.delete(reload);
    if (listeners.size === 0) reloaders.delete(sessionId);
  };
}
