const GB = 1024 ** 3;
const MEMORY_STEPS = [4, 8, 12, 16] as const;
const MAX_HOST_SHARE = 0.75;

const records = (json: string): Record<string, unknown>[] => {
  try {
    const parsed: unknown = JSON.parse(json);
    const list: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
    return list.filter(
      (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object",
    );
  } catch {
    return [];
  }
};

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const stringMap = (value: unknown): Record<string, string> =>
  Object.fromEntries(
    Object.entries(object(value)).filter((entry): entry is [string, string] => {
      return typeof entry[1] === "string";
    }),
  );

export interface ContainerInfo {
  id: string;
  state: string;
  labels: Record<string, string>;
  ip: string | null;
  searchDomains: string[];
  image: string | null;
}

export function parseContainers(json: string): ContainerInfo[] {
  return records(json).map((raw) => {
    const configuration = object(raw.configuration);
    const status = object(raw.status);
    const networks = Array.isArray(status.networks) ? status.networks.map(object) : [];
    const address = networks[0]?.ipv4Address;
    const search = object(configuration.dns).searchDomains;
    return {
      id: String(raw.id ?? configuration.id ?? ""),
      state: typeof status.state === "string" ? status.state : "unknown",
      labels: stringMap(configuration.labels),
      ip: typeof address === "string" && address ? (address.split("/")[0] ?? null) : null,
      searchDomains: Array.isArray(search) ? search.filter((item) => typeof item === "string") : [],
      image:
        typeof object(configuration.image).reference === "string"
          ? (object(configuration.image).reference as string)
          : null,
    };
  });
}

export interface VolumeInfo {
  name: string;
  labels: Record<string, string>;
  source: string | null;
  sizeInBytes: number | null;
}

export function parseVolumes(json: string): VolumeInfo[] {
  return records(json).map((raw) => {
    const configuration = object(raw.configuration);
    const size = Number(configuration.sizeInBytes);
    return {
      name: String(configuration.name ?? raw.id ?? ""),
      labels: stringMap(configuration.labels),
      source: typeof configuration.source === "string" ? configuration.source : null,
      sizeInBytes: Number.isFinite(size) && size > 0 ? size : null,
    };
  });
}

export interface ImageInfo {
  name: string;
  labels: Record<string, string>;
  created: number;
}

export function parseImages(json: string): ImageInfo[] {
  return records(json).flatMap((raw) => {
    const name = object(raw.configuration).name;
    if (typeof name !== "string") return [];
    const variants = Array.isArray(raw.variants) ? raw.variants.map(object) : [];
    const labels = Object.assign(
      {},
      ...variants.map((variant) => stringMap(object(object(variant.config).config).Labels)),
    ) as Record<string, string>;
    const created = Math.max(
      0,
      ...variants.map((variant) => Date.parse(String(object(variant.config).created)) || 0),
    );
    return [{ name, labels, created }];
  });
}

export const gbFromBytes = (bytes: number) => Math.round((bytes / GB) * 10) / 10;

export function memoryChoices(hostGb: number): number[] {
  const fits = MEMORY_STEPS.filter((gb) => gb <= hostGb * MAX_HOST_SHARE);
  return fits.length > 0 ? fits : [MEMORY_STEPS[0]];
}

const appleScriptString = (value: string) =>
  `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

const shellQuote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;

export function adminAppleScript(commands: readonly (readonly string[])[]): string {
  const shell = commands.map((command) => command.map(shellQuote).join(" ")).join(" && ");
  return `do shell script ${appleScriptString(shell)} with administrator privileges`;
}

const CANCELLED = /User canceled|\(-128\)/i;

const NS_ERROR = /Error Domain=\S+ Code=-?\d+ "([^"]+)"/;
const LONG_HASH = /\b[0-9a-f]{32,}\b/g;

const MISSING_PATH = /path '(?:.*\/\.worktrees\/[^/]+\/)?([^']+)' does not exist/;

export function friendlyError(raw: string): string {
  if (CANCELLED.test(raw)) return "The password dialog was closed.";
  const missing = MISSING_PATH.exec(raw)?.[1];
  if (missing) return `${missing} isn’t in this task’s files, so it can’t be mounted.`;
  const lines = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const line = lines.find((item) => /^Error:/i.test(item)) ?? lines[lines.length - 1] ?? "";
  const message = (line.match(NS_ERROR)?.[1] ?? line)
    .replace(/^Error:\s*(unknown:\s*)?/i, "")
    .replace(/^"|"$/g, "")
    .replace(LONG_HASH, (hash) => `${hash.slice(0, 8)}…`);
  if (!message) return "Something went wrong. The log has the details.";
  return message.length > 200 ? `${message.slice(0, 197)}…` : message;
}
