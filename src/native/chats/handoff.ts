import type { Session } from "@native/db/types";

export async function chatToTask(
  _sessionId: string,
  _input: { title?: string; projectId?: string; message?: string },
): Promise<Session> {
  throw new Error("Not available");
}
