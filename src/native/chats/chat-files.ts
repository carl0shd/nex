import type { SessionFile, SessionFilePreview } from "@native/chats/types";

export async function listSessionFiles(_sessionId: string): Promise<SessionFile[]> {
  return [];
}

export async function readSessionFile(
  _sessionId: string,
  _path: string,
): Promise<SessionFilePreview> {
  return { kind: "binary" };
}

export function watchSessionFiles(_sessionId: string, _onChange: () => void): () => void {
  return () => {};
}
