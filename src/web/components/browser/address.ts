const SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;
const LOCAL_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)$/i;
const LOCAL_SUFFIX = /\.(localhost|nex|local|test)$/i;
const SEARCH = "https://www.google.com/search?q=";

function hostOf(input: string): string {
  const end = input.search(/[/?#]/);
  const authority = end === -1 ? input : input.slice(0, end);
  return authority.replace(/:\d+$/, "");
}

export function isLocalHost(host: string): boolean {
  return LOCAL_HOST.test(host) || LOCAL_SUFFIX.test(host);
}

export function normalizeAddress(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^about:blank$/i.test(value)) return "about:blank";
  if (SCHEME.test(value)) return /^https?:\/\//i.test(value) ? value : null;
  if (/\s/.test(value)) return `${SEARCH}${encodeURIComponent(value)}`;
  const host = hostOf(value);
  if (isLocalHost(host)) return `http://${value}`;
  if (host.includes(".") || /:\d+$/.test(value.split(/[/?#]/)[0] ?? "")) {
    return `https://${value}`;
  }
  return `${SEARCH}${encodeURIComponent(value)}`;
}

export function splitUrl(url: string): { host: string; rest: string; secure: boolean } {
  try {
    const parsed = new URL(url);
    const rest = `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}${parsed.hash}`;
    return { host: parsed.host || url, rest, secure: parsed.protocol === "https:" };
  } catch {
    return { host: url, rest: "", secure: false };
  }
}
