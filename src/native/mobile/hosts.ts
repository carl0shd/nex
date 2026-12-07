export interface AppAddressOptions {
  port: number;
  dnsName: string | null;
  servePort: number;
}

const HTTPS_PORT = 443;

const withServePort = (dnsName: string, servePort: number) =>
  servePort === HTTPS_PORT ? dnsName : `${dnsName}:${servePort}`;

export const publicAddress = (dnsName: string, servePort: number) =>
  `https://${withServePort(dnsName.toLowerCase(), servePort)}`;

export const localAddress = (port: number) => `http://127.0.0.1:${port}`;

export function appHosts({ port, dnsName, servePort }: AppAddressOptions): string[] {
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  if (dnsName) hosts.push(dnsName.toLowerCase(), `${dnsName.toLowerCase()}:${servePort}`);
  return hosts;
}

export function appOrigins({ port, dnsName, servePort }: AppAddressOptions): string[] {
  const origins = [localAddress(port), `http://localhost:${port}`];
  if (dnsName) origins.push(publicAddress(dnsName, servePort));
  return origins;
}

export const allowedHost = (host: string | undefined, hosts: readonly string[]) =>
  Boolean(host) && hosts.includes(host!.toLowerCase());

export const allowedOrigin = (origin: string | undefined, origins: readonly string[]) =>
  Boolean(origin) && origins.includes(origin!.toLowerCase());

export function isHttps(host: string | undefined, dnsName: string | null): boolean {
  if (!host || !dnsName) return false;
  return host.toLowerCase().replace(/:\d+$/, "") === dnsName.toLowerCase();
}

// A browser sends `none` only for what the user typed or bookmarked, so neither lets another page in.
export const sameSiteFetch = (secFetchSite: string | undefined) =>
  secFetchSite === undefined || secFetchSite === "same-origin" || secFetchSite === "none";

export function previewOriginFor(
  host: string | undefined,
  { port, dnsName, servePort }: AppAddressOptions,
  tailnet: boolean,
): string {
  if (tailnet && dnsName) return publicAddress(dnsName, servePort);
  const name = host?.toLowerCase().replace(/:\d+$/, "");
  return `http://${name === "localhost" ? "localhost" : "127.0.0.1"}:${port}`;
}
