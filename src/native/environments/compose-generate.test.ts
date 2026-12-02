import { describe, expect, it } from "vite-plus/test";
import type { ProjectEnvironment } from "@native/db/types";
import { generatedCompose } from "@native/environments/compose-generate";

export const STACK: ProjectEnvironment = {
  services: [
    {
      name: "web",
      kind: "app",
      image: "node:22-alpine",
      command: "pnpm install --frozen-lockfile && pnpm dev --host 0.0.0.0",
      ports: [5173],
      env: { DATABASE_URL: "postgres://postgres:postgres@db:5432/app" },
      envFiles: [".env"],
      dependsOn: ["db"],
      memoryMb: 1024,
    },
    {
      name: "db",
      kind: "image",
      image: "postgres:16-alpine",
      ports: [5432],
      env: { POSTGRES_PASSWORD: "postgres" },
      data: { path: "/var/lib/postgresql/data" },
      ready: { command: ["pg_isready", "-U", "postgres"] },
      dependsOn: [],
      memoryMb: 512,
    },
    {
      name: "api",
      kind: "build",
      image: "",
      build: {
        context: "api",
        dockerfile: "docker/api/Dockerfile",
        target: "dev",
        args: { PY: "3.13" },
        contexts: { shared: "shared" },
        ssh: true,
      },
      mounts: [{ source: "api", target: "/app" }],
      volumes: ["/app/.venv"],
      ports: [8000],
      env: {},
      dependsOn: ["db"],
      memoryMb: 1024,
    },
  ],
  source: "detected",
  detectedFrom: ["package.json"],
  warnings: [],
};

describe("generated compose", () => {
  const yaml = generatedCompose(STACK);

  it("runs app services from the worktree with their own node_modules", () => {
    expect(yaml).toContain('  "web":\n    image: "node:22-alpine"\n    working_dir: "/workspace"');
    expect(yaml).toContain(
      '    entrypoint:\n      - "sh"\n      - "-c"\n      - "pnpm install --frozen-lockfile && pnpm dev --host 0.0.0.0"',
    );
    expect(yaml).toContain(
      '      - ".:/workspace"\n      - "web-node-modules:/workspace/node_modules"',
    );
    expect(yaml).toContain('    env_file:\n      - "./.env"');
  });

  it("keeps data stores on named volumes with their readiness check", () => {
    expect(yaml).toContain('      - "db-data:/var/lib/postgresql/data"');
    expect(yaml).toContain(
      '    healthcheck:\n      test:\n        - "CMD"\n        - "pg_isready"',
    );
    expect(yaml).toContain('volumes:\n  "db-data": {}\n  "web-node-modules": {}');
  });

  it("builds with the project's context, contexts and SSH agent", () => {
    expect(yaml).toContain(
      '    build:\n      context: "./api"\n      dockerfile: "../docker/api/Dockerfile"\n      target: "dev"',
    );
    expect(yaml).toContain('      additional_contexts:\n        "shared": "./shared"');
    expect(yaml).toContain('      ssh:\n        - "default"');
    expect(yaml).toContain('      - "./api:/app"\n      - "/app/.venv"');
  });
});
