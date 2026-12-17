import { RELEASE_INSTANCE } from "./instance";

export const NEX_ADDRESS_DOMAIN = "nex";
export const LOCAL_DOMAIN = "localhost";
export type AddressDomain = typeof NEX_ADDRESS_DOMAIN | typeof LOCAL_DOMAIN;
export const WEB_ENTRY_PORT = 80;
export const ENTRY_PORT = RELEASE_INSTANCE.entryPort;
const MAX_NAME = 40;

const DATA_STORES = new Set([
  "postgres",
  "postgresql",
  "postgis",
  "mysql",
  "mariadb",
  "mongo",
  "mongodb",
  "redis",
  "valkey",
  "memcached",
  "elasticsearch",
  "opensearch",
  "rabbitmq",
  "minio",
]);

export function imageRepository(image: string): string {
  const withoutDigest = image.split("@")[0] ?? image;
  const lastSlash = withoutDigest.lastIndexOf("/");
  const colon = withoutDigest.indexOf(":", lastSlash + 1);
  return colon === -1 ? withoutDigest : withoutDigest.slice(0, colon);
}

export function isDataImage(image: string): boolean {
  const name = imageRepository(image).split("/").at(-1) ?? "";
  return DATA_STORES.has(name.toLowerCase());
}

export function slugName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_NAME)
    .replace(/-+$/, "");
}

const LABEL = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

function sharedPrefix(name: string, names: readonly string[]): string | null {
  for (let at = name.lastIndexOf("-"); at > 0; at = name.lastIndexOf("-", at - 1)) {
    const prefix = name.slice(0, at + 1);
    if (names.filter((other) => other.startsWith(prefix)).length >= 2) return prefix;
  }
  return null;
}

export function shortNames(names: readonly string[]): Map<string, string> {
  const short = new Map(
    names.map((name) => {
      const prefix = sharedPrefix(name, names);
      const rest = prefix ? name.slice(prefix.length) : name;
      return [name, LABEL.test(rest) ? rest : name] as const;
    }),
  );
  for (let changed = true; changed;) {
    changed = false;
    const counts = new Map<string, number>();
    for (const value of short.values()) counts.set(value, (counts.get(value) ?? 0) + 1);
    for (const [name, value] of short) {
      if (value !== name && (counts.get(value) ?? 0) > 1) {
        short.set(name, name);
        changed = true;
      }
    }
  }
  return short;
}

export const originFor = (address: string, port: number) =>
  port === 80 ? `http://${address}` : `http://${address}:${port}`;
