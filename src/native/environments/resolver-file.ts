import { NEX_DOMAIN } from "./labels";

export const RESOLVER_DIR = "/etc/resolver";
export const NEX_RESOLVER = `${RESOLVER_DIR}/nex`;
const APPLE_PREFIX = `${RESOLVER_DIR}/containerization`;
export const DISCOVERY_RESOLVER = `${APPLE_PREFIX}.nexsvc`;
export const LEGACY_RESOLVER = `${APPLE_PREFIX}.${NEX_DOMAIN}`;
export const DNS_HOST = "127.0.0.1";
export const DNS_PORTS = [53535, 53536, 53537, 53538, 53539, 53540, 53541, 53542, 53543, 53544];
export const GATEWAY_ANCHOR = "com.apple/nex";
export const GATEWAY_RULES = "/etc/pf.anchors/nex";
export const GATEWAY_DAEMON = "/Library/LaunchDaemons/com.nex.app.container-dns.plist";

export const resolverContents = (port: number) =>
  `nameserver ${DNS_HOST}\nport ${port}\nsearch_order 1\n`;

export interface ResolverConfig {
  nameservers: string[];
  port: number | null;
  domain: string | null;
  searchOrder: number | null;
}

export function parseResolver(text: string): ResolverConfig {
  const config: ResolverConfig = { nameservers: [], port: null, domain: null, searchOrder: null };
  for (const line of text.split("\n")) {
    const [key, value] = line.replace(/#.*/, "").trim().split(/\s+/);
    if (!key || !value) continue;
    if (key === "nameserver") config.nameservers.push(value);
    else if (key === "port") config.port = Number(value) || null;
    else if (key === "domain") config.domain = value;
    else if (key === "search_order") config.searchOrder = Number(value);
  }
  return config;
}

export function resolverMatches(text: string | null, port: number | null): boolean {
  if (text === null || port === null) return false;
  const config = parseResolver(text);
  return (
    config.nameservers.length === 1 &&
    config.nameservers[0] === DNS_HOST &&
    config.port === port &&
    config.searchOrder === 1 &&
    (config.domain === null || config.domain === NEX_DOMAIN)
  );
}

export interface ResolverFiles {
  nex: string | null;
  discovery: boolean;
  legacy: boolean;
  gatewayRules: boolean;
  gatewayDaemon: boolean;
}

const appleLeftovers = (files: ResolverFiles) =>
  files.discovery || files.legacy || files.gatewayRules || files.gatewayDaemon;

export const addressesRegistered = (files: ResolverFiles, port: number | null) =>
  resolverMatches(files.nex, port) && !appleLeftovers(files);

function leftoverCommands(files: ResolverFiles): string[][] {
  const paths = [
    ...(files.discovery ? [DISCOVERY_RESOLVER] : []),
    ...(files.legacy ? [LEGACY_RESOLVER] : []),
    ...(files.gatewayRules ? [GATEWAY_RULES] : []),
    ...(files.gatewayDaemon ? [GATEWAY_DAEMON] : []),
  ];
  return [
    ...(paths.length > 0 ? [["/bin/rm", "-f", ...paths]] : []),
    ...(files.gatewayRules ? [["/sbin/pfctl", "-a", GATEWAY_ANCHOR, "-F", "all"]] : []),
  ];
}

export function registerCommands(staged: string, files: ResolverFiles): string[][] {
  return [
    ["/bin/mkdir", "-p", RESOLVER_DIR],
    ["/usr/bin/install", "-m", "0644", staged, NEX_RESOLVER],
    ...leftoverCommands(files),
  ];
}

export function unregisterCommands(files: ResolverFiles): string[][] {
  const resolver = files.nex !== null ? [["/bin/rm", "-f", NEX_RESOLVER]] : [];
  return [...resolver, ...leftoverCommands(files)];
}
