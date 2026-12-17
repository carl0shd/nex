import { describe, expect, it } from "vite-plus/test";
import {
  observedServices,
  observedStatus,
  ownerOf,
  parseComposePorts,
  reachedDirectly,
  parseContainers,
  parseCwds,
  parseListeners,
  parsePorts,
  processName,
  processesOf,
  proxyTaskOf,
  upstreamOf,
  type ObservedContainer,
  type ObservedService,
} from "./observed";
import { hostPorts, isRoute, routeRequest } from "./proxy-routing";

const WORKTREE = "/Users/me/Documents/app/.worktrees/foo";

const container = (patch: Partial<ObservedContainer>): ObservedContainer => ({
  project: "nex-foo",
  workingDir: WORKTREE,
  service: "web",
  name: "nex-foo-web-1",
  image: "node:22",
  state: "running",
  health: null,
  exitCode: null,
  ports: [],
  exposed: [],
  configFiles: [],
  ...patch,
});

describe("parsePorts", () => {
  it("keeps published tcp ports, preferring IPv4", () => {
    expect(
      parsePorts("5173/tcp, 0.0.0.0:32879->80/tcp, [::]:32879->80/tcp, 127.0.0.1:32884->8000/tcp"),
    ).toEqual([
      { address: "127.0.0.1", host: 32879, container: 80 },
      { address: "127.0.0.1", host: 32884, container: 8000 },
    ]);
  });
});

describe("parseContainers", () => {
  it("reads compose labels, health and exit codes", () => {
    const line = [
      "nex-foo",
      WORKTREE,
      "db",
      "running",
      "Up 2 minutes (health: starting)",
      "nex-foo-db-1",
      "postgres:16",
      "127.0.0.1:32876->5432/tcp",
    ].join("\t");
    const exited = [
      "nex-foo",
      WORKTREE,
      "migrate",
      "exited",
      "Exited (1) 3 seconds ago",
      "x",
      "app",
      "",
    ].join("\t");
    const [db, migrate] = parseContainers(`${line}\n${exited}\n\t\t\t`);
    expect(db).toMatchObject({ service: "db", health: "starting", image: "postgres:16" });
    expect(db?.ports).toEqual([{ address: "127.0.0.1", host: 32876, container: 5432 }]);
    expect(migrate).toMatchObject({ state: "exited", exitCode: 1 });
  });
});

describe("ownerOf", () => {
  const worktrees = [
    { sessionId: "a", path: WORKTREE },
    { sessionId: "b", path: `${WORKTREE}-2` },
  ];

  it("matches on a path boundary, case-insensitively", () => {
    expect(ownerOf(WORKTREE, worktrees)).toBe("a");
    expect(ownerOf(`${WORKTREE.toLowerCase()}/oberon`, worktrees)).toBe("a");
    expect(ownerOf(`${WORKTREE}-2/api`, worktrees)).toBe("b");
    expect(ownerOf("/Users/me/Documents/app", worktrees)).toBeNull();
  });
});

describe("processes", () => {
  it("names dev servers and groups their ports by process", () => {
    const listeners = parseListeners(
      "p46980\ncnode\nn[::1]:5176\nn127.0.0.1:5176\np9\ncruby\nn*:3000\n",
    );
    const cwds = parseCwds("p46980\nfcwd\nn/w/oberon\np9\nfcwd\nn/w\n");
    const args = new Map([
      [46980, "node /w/oberon/node_modules/.bin/vite --port 5176"],
      [9, "ruby bin/rails server"],
    ]);
    expect(processesOf(listeners, cwds, args)).toEqual([
      { pid: 46980, name: "vite", cwd: "/w/oberon", ports: [{ address: "::1", port: 5176 }] },
      { pid: 9, name: "ruby", cwd: "/w", ports: [{ address: "127.0.0.1", port: 3000 }] },
    ]);
    expect(processName("python3", "python3 manage.py runserver")).toBe("django");
  });
});

describe("observedServices", () => {
  const address = { slug: "foo", port: 80, nex: true };

  it("gives the frontend the task address and forwards random host ports", () => {
    const services = observedServices(
      {
        containers: [
          container({
            service: "api",
            ports: [{ address: "127.0.0.1", host: 32001, container: 8000 }],
          }),
          container({
            service: "web",
            ports: [{ address: "127.0.0.1", host: 32002, container: 5173 }],
          }),
          container({
            service: "db",
            image: "postgres:16",
            ports: [{ address: "127.0.0.1", host: 32003, container: 5432 }],
          }),
          container({ service: "worker", exitCode: 1, state: "exited" }),
        ],
        processes: [],
      },
      address,
    );
    const byName = new Map(services.map((service) => [service.name, service]));
    expect(byName.get("web")).toMatchObject({ main: true, url: "http://foo.nex", localPort: 5173 });
    expect(byName.get("api")).toMatchObject({
      main: false,
      url: "http://api.foo.nex",
      localPort: 8000,
    });
    expect(byName.get("db")).toMatchObject({ role: "data", url: null, localPort: 5432 });
    expect(byName.get("worker")).toMatchObject({ state: "failed", detail: "Exited with code 1" });
    expect(observedStatus(services, false)).toBe("down");

    const table = proxyTaskOf("foo", services, false, 1);
    expect(table.main).toBe("web");
    expect(table.services.find((service) => service.name === "db")?.ports).toEqual([
      { host: 5432, container: 5432, raw: true },
    ]);
    expect(upstreamOf(services, "nex-foo/api", 8000)).toEqual({ host: "127.0.0.1", port: 32001 });
  });

  it("routes a dev server straight to its own port", () => {
    const services = observedServices(
      {
        containers: [],
        processes: [
          { pid: 7, name: "vite", cwd: WORKTREE, ports: [{ address: "::1", port: 5176 }] },
        ],
      },
      address,
    );
    expect(services[0]).toMatchObject({ main: true, url: "http://foo.nex", localPort: 5176 });
    expect(proxyTaskOf("foo", services, false, 1).services[0]?.ports).toEqual([]);
    expect(upstreamOf(services, "process:7", 5176)).toEqual({ host: "::1", port: 5176 });
  });
});

describe("a real compose project", () => {
  const WT = "/Users/me/app/.worktrees/kickoff";
  const files = `${WT}/docker-compose.yml,${WT}/compose.nex.yaml`;
  const line = (service: string, image: string, ports: string) =>
    [
      "nex-kickoff",
      WT,
      service,
      "running",
      "Up 2 hours",
      `nex-kickoff-${service}-1`,
      image,
      ports,
      files,
    ].join("\t");
  const ps = [
    line(
      "triton-django",
      "nex-kickoff-triton-django",
      "127.0.0.1:32883->5678/tcp, 127.0.0.1:32884->8000/tcp",
    ),
    line("triton-celeryworker", "nex-kickoff-triton-celeryworker", "127.0.0.1:32885->5679/tcp"),
    line("postgres", "postgres:16-alpine", "127.0.0.1:32876->5432/tcp"),
    line("oberon-web", "nex-kickoff-oberon-web", "5173/tcp, 127.0.0.1:32879->80/tcp"),
    line(
      "mailpit",
      "axllent/mailpit:latest",
      "1110/tcp, 127.0.0.1:32877->1025/tcp, 127.0.0.1:32878->8025/tcp",
    ),
  ].join("\n");
  const config = JSON.stringify({
    services: {
      "triton-django": {
        ports: [
          { target: 8000, published: "8000" },
          { target: 5678, published: "5678" },
        ],
      },
      "triton-celeryworker": { ports: [{ target: 5679, published: "5677" }] },
      postgres: { ports: [{ target: 5432, published: "5432" }] },
      "oberon-web": { ports: [{ target: 80, published: "5173" }] },
      mailpit: {
        ports: [
          { target: 1025, published: "1025" },
          { target: 8025, published: "8025" },
        ],
      },
    },
  });

  it("uses the compose file's host ports and order, never a debugger port", () => {
    const containers = parseContainers(ps);
    expect(containers[0]?.configFiles).toEqual([
      `${WT}/docker-compose.yml`,
      `${WT}/compose.nex.yaml`,
    ]);
    const services = observedServices(
      { containers, processes: [] },
      { slug: "kick", port: 80, nex: true },
      new Map([["nex-kickoff", parseComposePorts(config)]]),
    );
    const byName = new Map(services.map((service) => [service.name, service]));
    expect(byName.get("triton-django")).toMatchObject({
      url: "http://triton-django.kick.nex",
      localPort: 8000,
    });
    expect(byName.get("triton-celeryworker")).toMatchObject({ role: "background", url: null });
    expect(byName.get("oberon-web")).toMatchObject({
      main: true,
      url: "http://kick.nex",
      localPort: 5173,
    });
    const task = proxyTaskOf("kick", services, false, 1);
    expect(hostPorts([task])).toEqual([1025, 5173, 5432, 5677, 5678, 8000, 8025]);
    const route = routeRequest(
      { tasks: [task], viewing: "kick", entryPort: 80 },
      { listenPort: 5173, host: "localhost:5173" },
    );
    expect(isRoute(route) && [route.service.name, route.port]).toEqual(["oberon-web", 80]);
    expect(upstreamOf(services, "nex-kickoff/oberon-web", 80)).toEqual({
      host: "127.0.0.1",
      port: 32879,
    });
  });
});

describe("containers reached at their own address", () => {
  it("routes unpublished ports to the container and forwards the compose host ports", () => {
    const [django] = parseContainers(
      [
        "nex-foo",
        WORKTREE,
        "api",
        "running",
        "Up 1 minute",
        "nex-foo-api-1",
        "nex-foo-api",
        "5678/tcp, 8000/tcp",
        "",
      ].join("\t"),
    );
    expect(django?.exposed).toEqual([5678, 8000]);
    const direct = reachedDirectly(django as ObservedContainer, "192.168.97.4");
    const declared = new Map([
      [
        "nex-foo",
        parseComposePorts(
          JSON.stringify({ services: { api: { ports: [{ target: 8000, published: "8000" }] } } }),
        ),
      ],
    ]);
    const [api] = observedServices(
      { containers: [direct], processes: [] },
      { slug: "foo", port: 80, nex: true },
      declared,
    );
    expect(api).toMatchObject({ url: "http://foo.nex", localPort: 8000 });
    expect(upstreamOf([api as ObservedService], "nex-foo/api", 8000)).toEqual({
      host: "192.168.97.4",
      port: 8000,
    });
    expect(hostPorts([proxyTaskOf("foo", [api as ObservedService], false, 1)])).toEqual([8000]);
  });
});

describe("routing observed tasks", () => {
  const address = { slug: "foo", port: 80, nex: true };

  it("listens on the container port only when the published port differs", () => {
    const services = observedServices(
      {
        containers: [
          container({
            service: "api",
            ports: [{ address: "127.0.0.1", host: 32001, container: 8000 }],
          }),
          container({
            service: "web",
            ports: [{ address: "127.0.0.1", host: 5173, container: 5173 }],
          }),
          container({
            service: "proxy",
            ports: [{ address: "127.0.0.1", host: 32004, container: 80 }],
          }),
        ],
        processes: [
          { pid: 9, name: "vite", cwd: WORKTREE, ports: [{ address: "::1", port: 5180 }] },
        ],
      },
      address,
    );
    const task = proxyTaskOf("foo", services, false, 1);
    expect(hostPorts([task])).toEqual([8000]);
    const route = routeRequest(
      { tasks: [task], viewing: "foo", entryPort: 80 },
      { listenPort: 8000, host: "localhost:8000" },
    );
    expect(isRoute(route) && [route.service.container, route.port]).toEqual(["nex-foo/api", 8000]);
    const devServer = routeRequest(
      { tasks: [task], viewing: "foo", entryPort: 80 },
      { listenPort: 80, host: "vite.foo.nex" },
    );
    expect(isRoute(devServer) && [devServer.service.container, devServer.port]).toEqual([
      "process:9",
      5180,
    ]);
  });
});

describe("observedStatus", () => {
  it("reads the task's state from its services", () => {
    expect(observedStatus([], false)).toBe("none");
    expect(observedStatus([], true)).toBe("starting");
    expect(observedStatus([{ state: "ready" }, { state: "exited" }], false)).toBe("running");
    expect(observedStatus([{ state: "stopped" }, { state: "exited" }], false)).toBe("paused");
    expect(observedStatus([{ state: "failed" }], false)).toBe("failed");
  });
});
