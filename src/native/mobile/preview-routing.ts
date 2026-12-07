import type { IncomingHttpHeaders, OutgoingHttpHeaders } from "http";
import {
  parsePreviewPath,
  previewPrefix,
  taskLabels,
  urlOf,
  type PreviewPath,
} from "./preview-paths";

export {
  OPEN_PATH,
  parsePreviewPath,
  previewHost,
  previewPrefix,
  previewServices,
  type PreviewPath,
  type PreviewService,
} from "./preview-paths";

const NEX_COOKIE = /^nex(dev)?-(device|preview)$/i;

export interface LocationContext {
  slug: string;
  sessionId: string;
  service: string | null;
}

export function previewLocation(location: string, { slug, sessionId, service }: LocationContext) {
  if (location.startsWith("/") && !location.startsWith("//")) {
    return `${previewPrefix(sessionId, service)}${location}`;
  }
  const url = urlOf(location);
  const labels = url && taskLabels(url.hostname.toLowerCase(), slug);
  if (!url || !labels || labels.length > 1) return location;
  const path = url.href.slice(url.origin.length) || "/";
  return `${previewPrefix(sessionId, labels[0] ?? null)}${path}`;
}

export function stripNexCookies(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const kept = header
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !NEX_COOKIE.test(part.split("=")[0]?.trim() ?? ""));
  return kept.length > 0 ? kept.join("; ") : undefined;
}

function frameableCookie(cookie: string, https: boolean): string | null {
  const [pair, ...attributes] = cookie.split(";");
  const name = pair?.split("=")[0]?.trim() ?? "";
  if (!name || NEX_COOKIE.test(name)) return null;
  const kept = attributes
    .map((attribute) => attribute.trim())
    .filter((attribute) => attribute && !/^domain=/i.test(attribute))
    .filter((attribute) => https || !/^secure$/i.test(attribute))
    .map((attribute) =>
      !https && /^samesite=none$/i.test(attribute) ? "SameSite=Lax" : attribute,
    );
  return [pair?.trim(), ...kept].join("; ");
}

function withoutFrameAncestors(policy: string): string {
  return policy
    .split(";")
    .map((directive) => directive.trim())
    .filter((directive) => directive && !/^frame-ancestors\b/i.test(directive))
    .join("; ");
}

const asList = (value: string | string[] | number | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [String(value)];

export function frameableHeaders(
  headers: IncomingHttpHeaders,
  { https, location }: { https: boolean; location?: LocationContext },
): OutgoingHttpHeaders {
  const result: OutgoingHttpHeaders = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined || name === "x-frame-options") continue;
    if (name === "connection" || name === "keep-alive") continue;
    if (name === "content-security-policy" || name === "content-security-policy-report-only") {
      const policies = asList(value).map(withoutFrameAncestors).filter(Boolean);
      if (policies.length > 0) result[name] = policies.join(", ");
      continue;
    }
    if (name === "set-cookie") {
      const cookies = asList(value).flatMap((cookie) => frameableCookie(cookie, https) ?? []);
      if (cookies.length > 0) result[name] = cookies;
      continue;
    }
    if (name === "location" && typeof value === "string" && location) {
      result.location = previewLocation(value, location);
      continue;
    }
    result[name] = value;
  }
  return result;
}

const HOP_BY_HOP = ["connection", "keep-alive", "proxy-connection", "te", "trailer", "upgrade"];

export interface ForwardContext {
  host: string;
  previewOrigins: readonly string[];
  taskOrigin: (path: PreviewPath | null) => string;
  upgrade?: boolean;
}

function taskReferer(referer: string, context: ForwardContext): string | undefined {
  const url = urlOf(referer);
  if (!url || !context.previewOrigins.includes(url.origin.toLowerCase())) return undefined;
  const path = url.href.slice(url.origin.length);
  const preview = parsePreviewPath(path);
  return `${context.taskOrigin(preview)}${preview ? preview.rest || "/" : path}`;
}

export function forwardHeaders(
  incoming: IncomingHttpHeaders,
  context: ForwardContext,
): OutgoingHttpHeaders {
  const headers: OutgoingHttpHeaders = {};
  for (const [name, value] of Object.entries(incoming)) {
    if (value === undefined) continue;
    if (!context.upgrade && HOP_BY_HOP.includes(name)) continue;
    headers[name] = value;
  }
  headers.host = context.host;
  const cookie = stripNexCookies(incoming.cookie);
  if (cookie) headers.cookie = cookie;
  else delete headers.cookie;
  const origin = incoming.origin?.toLowerCase();
  if (origin && context.previewOrigins.includes(origin)) headers.origin = context.taskOrigin(null);
  const referer = incoming.referer && taskReferer(incoming.referer, context);
  if (referer) headers.referer = referer;
  else if (incoming.referer) delete headers.referer;
  return headers;
}

export function previewTarget(
  path: string | undefined,
  referer: string | undefined,
  fallback: { sessionId: string; service: string | null },
): { sessionId: string; service: string | null; path: string; prefixed: boolean } {
  const own = parsePreviewPath(path);
  if (own) {
    return {
      sessionId: own.sessionId,
      service: own.service,
      path: own.rest || "/",
      prefixed: true,
    };
  }
  const from = urlOf(referer);
  const via = from ? parsePreviewPath(from.href.slice(from.origin.length)) : null;
  const choice = via && via.sessionId === fallback.sessionId ? via : fallback;
  return {
    sessionId: choice.sessionId,
    service: choice.service,
    path: path || "/",
    prefixed: false,
  };
}
