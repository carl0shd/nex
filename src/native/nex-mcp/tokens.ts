import { randomBytes } from "crypto";

const tokenBySession = new Map<string, string>();
const sessionByToken = new Map<string, string>();

export function tokenFor(sessionId: string): string {
  const known = tokenBySession.get(sessionId);
  if (known) return known;
  const token = randomBytes(32).toString("base64url");
  tokenBySession.set(sessionId, token);
  sessionByToken.set(token, sessionId);
  return token;
}

export const sessionForToken = (token: string): string | null => sessionByToken.get(token) ?? null;

export function dropToken(sessionId: string): void {
  const token = tokenBySession.get(sessionId);
  if (!token) return;
  tokenBySession.delete(sessionId);
  sessionByToken.delete(token);
}
