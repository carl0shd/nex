import { imageRepository, isDataImage, originFor, shortNames } from "./definition";
import type { ProxyTask } from "./proxy-routing";
import type { TaskEnvService, TaskEnvServiceState, TaskEnvStatus } from "./types";

export const COMPOSE_PROJECT_LABEL = "com.docker.compose.project";
export const COMPOSE_SERVICE_LABEL = "com.docker.compose.service";
export const COMPOSE_DIR_LABEL = "com.docker.compose.project.working_dir";
export const COMPOSE_FILES_LABEL = "com.docker.compose.project.config_files";

export interface PublishedPort {
  address: string;
  host: number;
  container: number;
  direct?: boolean;
}

export type Health = "starting" | "healthy" | "unhealthy" | null;

export interface ObservedContainer {
  project: string;
  workingDir: string;
  service: string;
  name: string;
  image: string;
  state: string;
  health: Health;
  exitCode: number | null;
  ports: PublishedPort[];
  exposed: number[];
  configFiles: string[];
  ip?: string;
}

export interface DeclaredPort {
  container: number;
  host: number | null;
}

export type ComposePorts = ReadonlyMap<string, readonly DeclaredPort[]>;

export interface ListeningPort {
  address: string;
  port: number;
}

export interface ObservedProcess {
  pid: number;
  name: string;
  cwd: string;
  ports: ListeningPort[];
}

export interface Worktree {
  sessionId: string;
  path: string;
}

export const DOCKER_PS_FORMAT = [
  `{{.Label "${COMPOSE_PROJECT_LABEL}"}}`,
  `{{.Label "${COMPOSE_DIR_LABEL}"}}`,
  `{{.Label "${COMPOSE_SERVICE_LABEL}"}}`,
  "{{.State}}",
  "{{.Status}}",
  "{{.Names}}",
  "{{.Image}}",
  "{{.Ports}}",
  `{{.Label "${COMPOSE_FILES_LABEL}"}}`,
].join("\t");

const PUBLISHED = /(?:(\[[0-9a-f:]*\]|[0-9.]+):)?(\d+)->(\d+)\/tcp/gi;
const EXPOSED = /(?:^|[\s,])(\d+)\/tcp/g;

export const parseExposed = (text: string): number[] =>
  [
    ...new Set([
      ...[...text.matchAll(EXPOSED)].map((match) => Number(match[1])),
      ...parsePorts(text).map((port) => port.container),
    ]),
  ].toSorted((a, b) => a - b);

export const reachedDirectly = (container: ObservedContainer, ip: string): ObservedContainer => ({
  ...container,
  ip,
});

function portsOf(
  container: ObservedContainer,
  declared: readonly DeclaredPort[] | undefined,
): PublishedPort[] {
  const { ip } = container;
  if (!ip) return [...container.ports];
  const known = [
    ...new Set([...container.exposed, ...(declared ?? []).map((port) => port.container)]),
  ];
  return known.map(
    (port): PublishedPort =>
      container.ports.find((item) => item.container === port) ?? {
        address: ip,
        host: port,
        container: port,
        direct: true,
      },
  );
}
const WILDCARD = new Set(["0.0.0.0", "::", "[::]", "*", ""]);

export function loopbackOf(address: string): string {
  const bare = address.replace(/^\[|\]$/g, "");
  if (WILDCARD.has(address) || WILDCARD.has(bare)) return "127.0.0.1";
  return bare;
}

export function parsePorts(text: string): PublishedPort[] {
  const byContainer = new Map<number, PublishedPort>();
  for (const match of text.matchAll(PUBLISHED)) {
    const port: PublishedPort = {
      address: loopbackOf(match[1] ?? ""),
      host: Number(match[2]),
      container: Number(match[3]),
    };
    const known = byContainer.get(port.container);
    if (!known || (known.address.includes(":") && !port.address.includes(":"))) {
      byContainer.set(port.container, port);
    }
  }
  return [...byContainer.values()].toSorted((a, b) => a.container - b.container);
}

function healthOf(status: string): Health {
  if (/health: starting/i.test(status)) return "starting";
  if (/\(unhealthy\)/i.test(status)) return "unhealthy";
  if (/\(healthy\)/i.test(status)) return "healthy";
  return null;
}

export function parseContainers(output: string): ObservedContainer[] {
  return output
    .split("\n")
    .filter((line) => line.trim())
    .flatMap((line) => {
      const [project = "", workingDir = "", service = "", state = "", status = "", name = ""] =
        line.split("\t");
      const [, , , , , , image = "", ports = "", files = ""] = line.split("\t");
      if (!project || !workingDir || !service) return [];
      const code = /Exited \((-?\d+)\)/.exec(status)?.[1];
      return [
        {
          project,
          workingDir,
          service,
          name,
          image,
          state: state.toLowerCase(),
          health: healthOf(status),
          exitCode: code === undefined ? null : Number(code),
          ports: parsePorts(ports),
          exposed: parseExposed(ports),
          configFiles: files.split(",").filter(Boolean),
        },
      ];
    });
}

const normalized = (path: string) => path.replace(/\/+$/, "").toLowerCase();

export function ownerOf(path: string, worktrees: readonly Worktree[]): string | null {
  const target = normalized(path);
  let best: Worktree | null = null;
  for (const worktree of worktrees) {
    const root = normalized(worktree.path);
    if (!root) continue;
    if (target !== root && !target.startsWith(`${root}/`)) continue;
    if (!best || root.length > normalized(best.path).length) best = worktree;
  }
  return best?.sessionId ?? null;
}

export interface LsofListener {
  pid: number;
  command: string;
  port: number;
  address: string;
}

export function parseListeners(output: string): LsofListener[] {
  const found: LsofListener[] = [];
  let pid = 0;
  let command = "";
  for (const line of output.split("\n")) {
    const value = line.slice(1);
    if (line.startsWith("p")) pid = Number(value);
    else if (line.startsWith("c")) command = value;
    else if (line.startsWith("n")) {
      const match = /^(.*):(\d+)$/.exec(value);
      if (match && pid) {
        found.push({ pid, command, address: loopbackOf(match[1] ?? ""), port: Number(match[2]) });
      }
    }
  }
  return found;
}

export function parseCwds(output: string): Map<number, string> {
  const cwds = new Map<number, string>();
  let pid = 0;
  for (const line of output.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && pid) cwds.set(pid, line.slice(1));
  }
  return cwds;
}

const BIN_SCRIPT = /node_modules\/\.bin\/([\w.-]+)/;
const SCRIPT = /([\w.-]+)\.(?:m?[jt]s|py|rb)\b/;

export function processName(command: string, args: string): string {
  const bin = BIN_SCRIPT.exec(args)?.[1];
  if (bin) return bin;
  const words = args.trim().split(/\s+/);
  const program = (words[0] ?? command).split("/").at(-1) ?? command;
  if (/^(node|bun|deno|python\d?(\.\d+)?|ruby)$/.test(program)) {
    const script = words.slice(1).find((word) => !word.startsWith("-"));
    const name = script ? SCRIPT.exec(script.split("/").at(-1) ?? "")?.[1] : undefined;
    if (script === "manage.py" || name === "manage") return "django";
    if (name) return name;
  }
  return program || command;
}

export function processesOf(
  listeners: readonly LsofListener[],
  cwds: ReadonlyMap<number, string>,
  argsOf: ReadonlyMap<number, string>,
): ObservedProcess[] {
  const byPid = new Map<number, ObservedProcess>();
  for (const listener of listeners) {
    const cwd = cwds.get(listener.pid);
    if (!cwd) continue;
    const known = byPid.get(listener.pid);
    if (known) {
      if (!known.ports.some((item) => item.port === listener.port)) {
        known.ports.push({ address: listener.address, port: listener.port });
      }
      continue;
    }
    byPid.set(listener.pid, {
      pid: listener.pid,
      name: processName(listener.command, argsOf.get(listener.pid) ?? listener.command),
      cwd,
      ports: [{ address: listener.address, port: listener.port }],
    });
  }
  return [...byPid.values()];
}

const NOT_WEB_PORTS = new Set([
  21, 22, 25, 465, 587, 1025, 2525, 3306, 5432, 5672, 6379, 9092, 11211, 27017,
]);
const DEBUG_PORTS = new Set([5678, 5679, 9229, 9230]);
const FIRST_FORWARDED_PORT = 1024;
const WORKER =
  /celery|worker|sidekiq|flower|scheduler|resque|crontab|\bbeat\b|\bqueue\b|\bcron\b|\brq\b/i;
const PROXIES = /^(traefik|caddy|nginx-proxy|haproxy)$/;
const FRONTEND = /(^|-)(web|www|front|frontend|ui|client|site|app)(-|$)/;

export type ObservedRole = "open" | "background" | "data";

const isWebPort = (port: number) => !NOT_WEB_PORTS.has(port) && !DEBUG_PORTS.has(port);

export function containerRole(container: ObservedContainer): ObservedRole {
  if (isDataImage(container.image)) return "data";
  if (WORKER.test(container.service)) return "background";
  const ports = container.ports.map((port) => port.container);
  if (ports.some((port) => NOT_WEB_PORTS.has(port)) && !ports.some(isWebPort)) return "data";
  return ports.some(isWebPort) ? "open" : "background";
}

export const isProxyImage = (image: string) =>
  PROXIES.test(imageRepository(image).split("/").at(-1) ?? "");

export const webPortOf = (ports: readonly { container: number }[]) =>
  ports.find((port) => isWebPort(port.container))?.container;

export const isRawPort = (role: ObservedRole, container: number) =>
  role === "data" || !isWebPort(container);

const portNumber = (value: unknown): number | null => {
  const port = Number(typeof value === "string" ? value.split("-")[0] : value);
  return Number.isInteger(port) && port > 0 ? port : null;
};

export function parseComposePorts(json: string): Map<string, DeclaredPort[]> {
  const byService = new Map<string, DeclaredPort[]>();
  let config: {
    services?: Record<string, { ports?: { target?: unknown; published?: unknown }[] }>;
  };
  try {
    config = JSON.parse(json);
  } catch {
    return byService;
  }
  for (const [name, service] of Object.entries(config.services ?? {})) {
    const ports = (service.ports ?? []).flatMap((port) => {
      const container = portNumber(port.target);
      return container ? [{ container, host: portNumber(port.published) }] : [];
    });
    byService.set(name, ports);
  }
  return byService;
}

function declaredOrder(
  ports: readonly PublishedPort[],
  declared: readonly DeclaredPort[] | undefined,
): PublishedPort[] {
  if (!declared) return [...ports];
  const rank = (port: PublishedPort) => {
    const index = declared.findIndex((item) => item.container === port.container);
    return index === -1 ? declared.length : index;
  };
  return ports.toSorted((a, b) => rank(a) - rank(b));
}

function forwardsOf(
  role: ObservedRole,
  ports: readonly PublishedPort[],
  declared: readonly DeclaredPort[] | undefined,
): ObservedService["forwardable"] {
  return ports.flatMap((port) => {
    const wanted = declared?.find((item) => item.container === port.container)?.host;
    if (port.direct && wanted === undefined) return [];
    const host = wanted ?? port.container;
    if (host < FIRST_FORWARDED_PORT || (!port.direct && host === port.host)) return [];
    return [{ host, container: port.container, raw: isRawPort(role, port.container) }];
  });
}

function containerState(container: ObservedContainer): {
  state: TaskEnvServiceState;
  detail?: string;
} {
  switch (container.state) {
    case "running":
      if (container.health === "starting") return { state: "starting" };
      if (container.health === "unhealthy") return { state: "failed", detail: "Unhealthy" };
      return { state: "ready" };
    case "restarting":
      return { state: "starting", detail: "Restarting" };
    case "created":
      return { state: "starting" };
    case "exited":
      if (container.exitCode === 0) return { state: "exited", detail: "Finished" };
      if (container.exitCode !== null && STOP_CODES.has(container.exitCode)) {
        return { state: "stopped" };
      }
      return {
        state: "failed",
        detail: container.exitCode === null ? "Stopped" : `Exited with code ${container.exitCode}`,
      };
    default:
      return { state: "stopped" };
  }
}

const STOP_CODES = new Set([137, 143]);

export interface ObservedTask {
  containers: ObservedContainer[];
  processes: ObservedProcess[];
}

export interface AddressSettings {
  slug: string;
  port: number;
  nex: boolean;
}

export interface ObservedService extends TaskEnvService {
  key: string;
  role: ObservedRole;
  upstreams: { container: number; address: string; host: number }[];
  web: number | undefined;
  forwardable: { host: number; container: number; raw: boolean }[];
}

const processKey = (process: ObservedProcess) => `process:${process.pid}`;

export function observedServices(
  task: ObservedTask,
  address: AddressSettings,
  compose: ReadonlyMap<string, ComposePorts> = new Map(),
): ObservedService[] {
  const projects = new Set(task.containers.map((container) => container.project));
  const containerName = (container: ObservedContainer) =>
    projects.size > 1 ? `${container.project}-${container.service}` : container.service;
  const declaredOf = (container: ObservedContainer) =>
    compose.get(container.project)?.get(container.service);
  const portsByContainer = new Map(
    task.containers.map((container) => {
      const declared = declaredOf(container);
      return [container, declaredOrder(portsOf(container, declared), declared)] as const;
    }),
  );
  const entry = task.containers.find(
    (container) =>
      isProxyImage(container.image) &&
      webPortOf(portsByContainer.get(container) ?? []) !== undefined,
  );
  const fromContainers: ObservedService[] = task.containers.map((container) => {
    const declared = declaredOf(container);
    const ports = portsByContainer.get(container) ?? [];
    const role = entry === container ? "open" : containerRole({ ...container, ports });
    return {
      key: `${container.project}/${container.service}`,
      kind: "container",
      name: containerName(container),
      ...containerState(container),
      role,
      address: null,
      url: null,
      localhostUrl: null,
      localPort: null,
      main: false,
      ports: ports.map((port) => port.container),
      upstreams: ports.map((port) => ({
        container: port.container,
        address: port.address,
        host: port.host,
      })),
      web: role === "open" ? webPortOf(ports) : undefined,
      forwardable: forwardsOf(role, ports, declared),
    };
  });
  const taken = new Set(fromContainers.map((service) => service.name));
  const servers = task.processes.filter((process) =>
    process.ports.some((port) => isWebPort(port.port)),
  );
  const fromProcesses: ObservedService[] = servers.map((process) => {
    let name = process.name;
    for (let index = 2; taken.has(name); index++) name = `${process.name}-${index}`;
    taken.add(name);
    const ports = process.ports.map((port) => ({ container: port.port, ...port }));
    return {
      key: processKey(process),
      kind: "process",
      name,
      state: "ready",
      role: "open",
      address: null,
      url: null,
      localhostUrl: null,
      localPort: null,
      main: false,
      ports: process.ports.map((port) => port.port),
      upstreams: ports.map((port) => ({
        container: port.port,
        address: port.address,
        host: port.port,
      })),
      web: webPortOf(ports),
      forwardable: [],
    };
  });
  const services = [...fromContainers, ...fromProcesses];
  const open = services.filter((service) => service.web !== undefined);
  const entryService = entry ? fromContainers[task.containers.indexOf(entry)] : undefined;
  const main =
    entryService ?? open.find((service) => FRONTEND.test(service.name)) ?? open[0] ?? null;
  const labels = shortNames(open.map((service) => service.name));
  return services.map((service) => {
    if (service.web === undefined) {
      const first = service.forwardable[0] ?? service.upstreams[0];
      return { ...service, localPort: first ? (first.host ?? null) : null };
    }
    const isMain = service === main;
    const label = labels.get(service.name) ?? service.name;
    const host = (domain: string) =>
      isMain ? `${address.slug}.${domain}` : `${label}.${address.slug}.${domain}`;
    const nexAddress = host("nex");
    const local = host("localhost");
    const shown = address.nex ? nexAddress : local;
    const forwarded = service.forwardable.find((port) => port.container === service.web);
    const direct = service.upstreams.find((port) => port.container === service.web);
    return {
      ...service,
      main: isMain,
      address: shown,
      url: originFor(shown, address.port),
      localhostUrl: originFor(local, address.port),
      localPort: forwarded?.host ?? direct?.host ?? null,
    };
  });
}

const STARTING: ReadonlySet<TaskEnvServiceState> = new Set(["starting", "building", "pulling"]);

export function observedStatus(
  services: readonly Pick<TaskEnvService, "state">[],
  building: boolean,
): TaskEnvStatus {
  if (services.length === 0) return building ? "starting" : "none";
  const states = services.map((service) => service.state);
  if (building || states.some((state) => STARTING.has(state))) return "starting";
  const up = states.filter((state) => state === "ready").length;
  const failed = states.some((state) => state === "failed");
  if (up > 0) return failed ? "down" : "running";
  return failed ? "failed" : "paused";
}

export const projectsOf = (task: ObservedTask): string[] => [
  ...new Set(task.containers.map((container) => container.project)),
];

export function proxyTaskOf(
  slug: string,
  services: readonly ObservedService[],
  paused: boolean,
  startedAt: number,
): ProxyTask {
  const reachable = services.filter((service) => service.upstreams.length > 0);
  const labels = shortNames(
    reachable.filter((service) => service.web !== undefined).map((service) => service.name),
  );
  return {
    slug,
    startedAt,
    paused,
    main: services.find((service) => service.main)?.name ?? null,
    services: reachable.map((service) => ({
      name: service.name,
      label: labels.get(service.name) ?? service.name,
      container: service.key,
      web: service.web,
      ports: service.forwardable,
    })),
  };
}

export function upstreamOf(
  services: readonly ObservedService[],
  key: string,
  port: number,
): { host: string; port: number } | null {
  const found = services
    .find((service) => service.key === key)
    ?.upstreams.find((upstream) => upstream.container === port);
  return found ? { host: found.address, port: found.host } : null;
}
