export const TICKET_TTL_MS = 60_000;
export const GRANT_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_TICKETS = 50;
const MAX_GRANTS = 200;

export interface PreviewGrant {
  deviceId: string;
  sessionId: string;
  service: string | null;
  expiresAt: number;
}

interface Ticket {
  deviceId: string;
  sessionId: string;
  expiresAt: number;
}

export interface PreviewAccess {
  issue(deviceId: string, sessionId: string): string;
  redeem(ticket: string): { token: string; grant: PreviewGrant } | null;
  lookup(token: string): PreviewGrant | null;
  choose(token: string, sessionId: string, service: string | null): void;
  revokeDevice(deviceId: string): void;
  clear(): void;
}

function prune<T extends { expiresAt: number }>(map: Map<string, T>, now: number, max: number) {
  for (const [key, item] of map) if (item.expiresAt <= now) map.delete(key);
  while (map.size > max) map.delete(map.keys().next().value as string);
}

export function createPreviewAccess(now: () => number, token: () => string): PreviewAccess {
  const tickets = new Map<string, Ticket>();
  const grants = new Map<string, PreviewGrant>();

  const live = (key: string): PreviewGrant | null => {
    const grant = grants.get(key);
    if (!grant) return null;
    if (grant.expiresAt > now()) return grant;
    grants.delete(key);
    return null;
  };

  return {
    issue(deviceId, sessionId) {
      prune(tickets, now(), MAX_TICKETS - 1);
      const ticket = token();
      tickets.set(ticket, { deviceId, sessionId, expiresAt: now() + TICKET_TTL_MS });
      return ticket;
    },
    redeem(ticket) {
      const found = tickets.get(ticket);
      tickets.delete(ticket);
      if (!found || found.expiresAt <= now()) return null;
      prune(grants, now(), MAX_GRANTS - 1);
      const grant: PreviewGrant = {
        deviceId: found.deviceId,
        sessionId: found.sessionId,
        service: null,
        expiresAt: now() + GRANT_TTL_MS,
      };
      const key = token();
      grants.set(key, grant);
      return { token: key, grant };
    },
    lookup: live,
    choose(key, sessionId, service) {
      const grant = live(key);
      if (grant && grant.sessionId === sessionId) grants.set(key, { ...grant, service });
    },
    revokeDevice(deviceId) {
      for (const [key, ticket] of tickets) if (ticket.deviceId === deviceId) tickets.delete(key);
      for (const [key, grant] of grants) if (grant.deviceId === deviceId) grants.delete(key);
    },
    clear() {
      tickets.clear();
      grants.clear();
    },
  };
}
