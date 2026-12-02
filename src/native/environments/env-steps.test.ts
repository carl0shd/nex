import { describe, expect, it } from "vite-plus/test";
import type { EnvServiceDef, ProjectEnvironment } from "@native/db/types";
import { dataServices, stepServices } from "@native/environments/env-steps";

const service = (overrides: Partial<EnvServiceDef>): EnvServiceDef => ({
  name: "web",
  kind: "app",
  image: "node:22-alpine",
  ports: [],
  env: {},
  dependsOn: [],
  memoryMb: 512,
  ...overrides,
});

const env: ProjectEnvironment = {
  services: [
    service({ name: "web", ports: [3000], dependsOn: ["db", "cache"] }),
    service({ name: "worker", dependsOn: ["db"] }),
    service({
      name: "db",
      kind: "image",
      image: "postgres:16-alpine",
      env: { POSTGRES_PASSWORD: "postgres" },
      data: { path: "/var/lib/postgresql/data" },
    }),
    service({ name: "cache", kind: "image", image: "redis:7", data: { path: "/data" } }),
  ],
  taskPrepare: [{ service: "web", command: "npx prisma migrate deploy" }],
  prepare: [{ service: "web", command: "npx prisma db seed" }],
  source: "detected",
  detectedFrom: [],
  warnings: [],
};

describe("environment steps", () => {
  it("knows which services keep data and which run steps", () => {
    expect(dataServices(env).map((item) => item.name)).toEqual(["db", "cache"]);
    expect([...stepServices(env)]).toEqual(["web"]);
  });
});
