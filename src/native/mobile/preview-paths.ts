export interface PreviewPath {
  sessionId: string;
  service: string | null;
  rest: string;
}

export interface PreviewService {
  key: string | null;
  name: string;
  host: string;
  port: number;
  main: boolean;
}

export const PREVIEW_ROOT = "/preview/";
export const PREVIEWABLE_STATES: ReadonlySet<string> = new Set(["starting", "running", "down"]);
export const OPEN_PATH = "/__nex/open";

const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/;
const SERVICE_KEY = /^[a-z0-9-]{1,63}$/;
const LOCAL_DOMAIN = "localhost";
const NEX_DOMAIN = "nex";
const DEFAULT_HTTP_PORT = 80;

export function parsePreviewPath(url: string | undefined): PreviewPath | null {
  if (!url?.startsWith(PREVIEW_ROOT)) return null;
  const tail = url.slice(PREVIEW_ROOT.length);
  const end = tail.search(/[/?#]/);
  const head = end < 0 ? tail : tail.slice(0, end);
  const rest = end < 0 ? "" : tail.slice(end);
  const [sessionId, service, extra] = head.split("~");
  if (extra !== undefined || !sessionId || !SESSION_ID.test(sessionId)) return null;
  if (service !== undefined && !SERVICE_KEY.test(service)) return null;
  return { sessionId, service: service ?? null, rest };
}

export const previewPrefix = (sessionId: string, service: string | null) =>
  `${PREVIEW_ROOT}${sessionId}${service ? `~${service}` : ""}`;

export const previewOpenUrl = (
  origin: string,
  ticket: string,
  sessionId: string,
  service: string | null,
) =>
  `${origin}${OPEN_PATH}?ticket=${encodeURIComponent(ticket)}&to=${encodeURIComponent(`${previewPrefix(sessionId, service)}/`)}`;

export const previewHost = (slug: string, service: string | null) =>
  service ? `${service}.${slug}.${LOCAL_DOMAIN}` : `${slug}.${LOCAL_DOMAIN}`;

export function urlOf(value: string | null | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export function taskLabels(hostname: string, slug: string): string[] | null {
  for (const domain of [LOCAL_DOMAIN, NEX_DOMAIN]) {
    const suffix = `.${slug}.${domain}`;
    if (hostname === `${slug}.${domain}`) return [];
    if (hostname.endsWith(suffix)) return hostname.slice(0, -suffix.length).split(".");
  }
  return null;
}

export function previewServices(
  slug: string,
  services: readonly {
    name: string;
    main: boolean;
    url: string | null;
    localhostUrl: string | null;
  }[],
): PreviewService[] {
  return services.flatMap((service) => {
    const url = urlOf(service.localhostUrl ?? service.url);
    const labels = url && taskLabels(url.hostname.toLowerCase(), slug);
    if (!url || !labels || labels.length > 1) return [];
    const key = labels[0] ?? null;
    if (key !== null && !SERVICE_KEY.test(key)) return [];
    return [
      {
        key,
        name: service.name,
        host: url.host,
        port: Number(url.port) || DEFAULT_HTTP_PORT,
        main: key === null || service.main,
      },
    ];
  });
}
