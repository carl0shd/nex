import { afterEach, describe, expect, it } from "vite-plus/test";
import type { EnvServiceDef } from "@native/db/types";
import {
  bindTargets,
  buildingService,
  builtServices,
  composeEntry,
  composeFiles,
  composeOverride,
  failedBuild,
  failureReason,
  parseComposePs,
  parseDockerPs,
  parsePort,
  parseStats,
  skippedServices,
  webPorts,
  type ComposeConfig,
} from "@native/environments/compose-plan";
import { DEV_INSTANCE, RELEASE_INSTANCE, selectEnvInstance } from "@native/environments/instance";

const CONFIG: ComposeConfig = {
  services: {
    traefik: {
      image: "docker.io/traefik:v3.6.13",
      container_name: "pos_local_traefik",
      command: ["--providers.docker=true", "--entryPoints.web.address=:80"],
      ports: [{ target: 80 }, { target: 8080 }],
    },
    backend: {
      image: "pos_local_backend",
      build: { context: "/code/pos/backend" },
      container_name: "pos_local_backend",
      command: ["/start"],
      environment: { DJANGO_DEBUG: "True" },
      volumes: [
        { type: "bind", source: "/code/pos/.worktrees/a/backend", target: "/app" },
        { type: "bind", source: "/code/pos/.worktrees/a/docs", target: "/docs", read_only: true },
        { type: "volume", source: "venv", target: "/app/.venv" },
      ],
    },
    postgres: { image: "postgres:18", ports: [{ target: 5432 }] },
    dns: { image: "coredns", ports: [{ target: 53, protocol: "udp" }] },
  },
};

const backend: EnvServiceDef = {
  name: "backend",
  kind: "build",
  image: "",
  ports: [],
  env: { DJANGO_DEBUG: "False", POSTGRES_HOST: "postgres" },
  command: "/start --reload",
  dependsOn: [],
  memoryMb: 1024,
};

const options = {
  slug: "fix-login",
  worktreePath: "/code/pos/.worktrees/a",
  projectKey: "abc",
  services: [backend],
  edited: false,
};

describe("compose override", () => {
  afterEach(() => selectEnvInstance(RELEASE_INSTANCE));

  it("lets every task run the same compose without clashing", () => {
    const yaml = composeOverride(CONFIG, options);
    expect(yaml).toContain('  "traefik":\n    container_name: !reset null\n    restart: "no"');
    expect(yaml).toContain('  "backend":\n    container_name: !reset null\n    image: !reset null');
    expect(yaml).toContain(
      '    ports: !override\n      - "127.0.0.1::80"\n      - "127.0.0.1::8080"',
    );
    expect(yaml).toContain('      - "127.0.0.1::53/udp"');
    expect(yaml).toContain('      - "/code/pos/.worktrees/a:/nex-project:ro"');
    expect(yaml).toContain('      "nex.task": "fix-login"');
    expect(yaml).toContain('      "nex.service": "backend"');
    expect(yaml).not.toContain("environment:");
  });

  it("keeps each task's traefik to its own containers", () => {
    expect(composeOverride(CONFIG, options)).toContain(
      '      - "--providers.docker.constraints=Label(`com.docker.compose.project`,`nex-fix-login`)"',
    );
    selectEnvInstance(DEV_INSTANCE);
    expect(composeOverride(CONFIG, options)).toContain("`nexdev-fix-login`");
  });

  it("applies what you edited in Nex on top of compose", () => {
    const yaml = composeOverride(CONFIG, { ...options, edited: true });
    expect(yaml).toContain('    command: "/start --reload"');
    expect(yaml).toContain(
      '    environment:\n      "DJANGO_DEBUG": "False"\n      "POSTGRES_HOST": "postgres"',
    );
  });

  it("leaves out the services you removed in Nex, but never the proxy", () => {
    const listed = [backend, { ...backend, name: "postgres" }];
    expect(skippedServices(CONFIG, listed, true)).toEqual(["dns"]);
    expect(skippedServices(CONFIG, listed, false)).toEqual([]);
    const yaml = composeOverride(CONFIG, { ...options, services: listed, edited: true });
    expect(yaml).toContain('  "dns":\n    env_file: !reset []');
    expect(yaml).not.toContain('  "postgres":\n    env_file');
  });

  it("publishes the ports traefik routes to, so Nex can wait for them", () => {
    const config: ComposeConfig = {
      services: {
        ...CONFIG.services,
        frontend: {
          image: "node",
          labels: { "traefik.http.services.frontend.loadbalancer.server.port": "5173" },
        },
      },
    };
    expect(composeOverride(config, options)).toContain(
      '  "frontend":\n    restart: "no"\n    ports: !override\n      - "127.0.0.1::5173"',
    );
    expect(webPorts(config)).toEqual({ traefik: 80, frontend: 5173 });
  });

  it("finds the compose proxy that should answer the task's address", () => {
    expect(composeEntry(CONFIG)).toEqual({ service: "traefik", port: 80 });
    expect(
      composeEntry({ services: { web: { image: "node", ports: [{ target: 3000 }] } } }),
    ).toBeNull();
  });

  it("forwards file changes through the writable bind mounts of the worktree", () => {
    expect(bindTargets(CONFIG, "/code/pos/.worktrees/a/", "fix-login")).toEqual([
      {
        service: "backend",
        container: "nex-fix-login-backend-1",
        source: "backend",
        target: "/app",
      },
    ]);
  });

  it("reads which compose file a detected environment came from", () => {
    const env = { services: [], source: "detected" as const, warnings: [] };
    expect(composeFiles({ ...env, detectedFrom: ["docker-compose.local.yaml", ".env"] })).toEqual([
      "docker-compose.local.yaml",
    ]);
    expect(composeFiles({ ...env, detectedFrom: ["package.json"] })).toEqual([]);
    expect(
      composeFiles({ ...env, detectedFrom: [], compose: { files: ["compose.yaml"] } }),
    ).toEqual(["compose.yaml"]);
  });
});

describe("docker output", () => {
  it("reads compose ps as a list or one object per line", () => {
    const line = '{"Service":"backend","State":"exited","Health":"","ExitCode":1}';
    expect(
      parseComposePs(`${line}\n{"Service":"db","State":"running","Health":"healthy"}`),
    ).toEqual([
      { service: "backend", state: "exited", health: "", exitCode: 1 },
      { service: "db", state: "running", health: "healthy", exitCode: 0 },
    ]);
    expect(parseComposePs(`[${line}]`)).toHaveLength(1);
    expect(parseComposePs("")).toEqual([]);
  });

  it("reads containers, their exit codes, memory and published ports", () => {
    expect(
      parseDockerPs("nex-a\tbackend\texited\tExited (137) 2 minutes ago\tnex-a-backend-1\n"),
    ).toEqual([
      {
        project: "nex-a",
        service: "backend",
        state: "exited",
        exitCode: 137,
        name: "nex-a-backend-1",
      },
    ]);
    expect(
      parseStats("nex-a-db-1\t123.5MiB / 5.8GiB\nnex-a-web-1\t1.5GiB / 5.8GiB").get("nex-a-web-1"),
    ).toBe(1.5 * 1024 ** 3);
    expect(parsePort("127.0.0.1:32768\n")).toEqual({ host: "127.0.0.1", port: 32768 });
    expect(parsePort("0.0.0.0:32768\n[::]:32768")).toEqual({ host: "127.0.0.1", port: 32768 });
    expect(parsePort("")).toBeNull();
  });

  it("follows the build of each service and names the one that failed", () => {
    expect(
      builtServices({ services: { web: { build: { context: "." } }, db: { image: "postgres" } } }),
    ).toEqual(["web"]);
    const builds = ["frontend", "backend"];
    expect(buildingService("#12 [backend python-build-stage 4/18] RUN uv sync", builds)).toEqual({
      service: "backend",
      step: "python-build-stage 4/18 · RUN uv sync",
    });
    expect(buildingService("#1 [internal] load build definition", builds)).toBeNull();
    expect(buildingService("#12 [build-stage 5/5] RUN npm run build", builds)).toBeNull();
    expect(buildingService("#12 [build-stage 5/5] RUN npm run build", ["web"])).toEqual({
      service: "web",
      step: "build-stage 5/5 · RUN npm run build",
    });
    expect(buildingService("#3 [internal] load .dockerignore", ["web"])).toBeNull();
    expect(failedBuild("#11 [build-stage 4/5] RUN npm ci\n#11 ERROR: exit code: 1", ["web"])).toBe(
      "web",
    );
    const output = [
      "#16 [backend python-build-stage 4/18] RUN uv sync --locked",
      "#16 1.7 ERROR: Repository not found.",
      "#16 ERROR: process did not complete successfully: exit code: 1",
      'failed to solve: process "/bin/sh -c uv sync --locked" did not complete successfully: exit code: 1',
    ].join("\n");
    expect(failedBuild(output, ["frontend", "backend"])).toBe("backend");
    expect(failedBuild("target frontend: failed to solve: boom", ["frontend"])).toBe("frontend");
    expect(failureReason(output)).toBe(
      'process "/bin/sh -c uv sync --locked" did not complete successfully: exit code: 1',
    );
  });
});
