const SESSION_ID = /^[\w-]{1,128}$/;

export function openTaskMessage(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  const { type, sessionId } = data as Record<string, unknown>;
  if (type !== "open-task" || typeof sessionId !== "string") return null;
  return SESSION_ID.test(sessionId) ? sessionId : null;
}

export const taskHash = (sessionId: string) => `#/task/${encodeURIComponent(sessionId)}`;
