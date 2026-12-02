import { posix } from "path";
import type { EnvServiceDef, ProjectEnvironment } from "@native/db/types";
import { isNodeImage, orderServices, splitCommand, WORKSPACE_PATH } from "./definition";

const quoted = (value: string) => JSON.stringify(value);
const relative = (path: string) => (path ? `./${path}` : ".");

function list(key: string, values: readonly string[], indent = "    "): string[] {
  if (values.length === 0) return [];
  return [`${indent}${key}:`, ...values.map((value) => `${indent}  - ${quoted(value)}`)];
}

function map(key: string, values: Readonly<Record<string, string>>, indent = "    "): string[] {
  const entries = Object.entries(values);
  if (entries.length === 0) return [];
  return [
    `${indent}${key}:`,
    ...entries.map(([name, value]) => `${indent}  ${quoted(name)}: ${quoted(value)}`),
  ];
}

const modulesVolume = (service: EnvServiceDef) => `${service.name}-node-modules`;
const dataVolume = (service: EnvServiceDef) => `${service.name}-data`;

function buildLines(service: EnvServiceDef): string[] {
  const build = service.build;
  if (!build) return [];
  return [
    "    build:",
    `      context: ${quoted(relative(build.context))}`,
    `      dockerfile: ${quoted(posix.relative(build.context || ".", build.dockerfile))}`,
    ...(build.target ? [`      target: ${quoted(build.target)}`] : []),
    ...map("args", build.args ?? {}, "      "),
    ...map(
      "additional_contexts",
      Object.fromEntries(
        Object.entries(build.contexts ?? {}).map(([name, path]) => [name, relative(path)]),
      ),
      "      ",
    ),
    ...(build.ssh ? ["      ssh:", '        - "default"'] : []),
  ];
}

function serviceLines(service: EnvServiceDef): string[] {
  const app = service.kind === "app";
  const node = app && isNodeImage(service.image);
  const workdir = app ? (service.workdir ?? WORKSPACE_PATH) : service.workdir;
  const command = service.command?.trim();
  const volumes = [
    ...(app ? [`.:${WORKSPACE_PATH}`] : []),
    ...(app ? [] : (service.mounts ?? [])).map(
      (mount) => `${relative(mount.source)}:${mount.target}${mount.readOnly ? ":ro" : ""}`,
    ),
    ...(service.data ? [`${dataVolume(service)}:${service.data.path}`] : []),
    ...(node && workdir
      ? [`${modulesVolume(service)}:${posix.join(workdir, "node_modules")}`]
      : []),
    ...(app ? [] : (service.volumes ?? [])),
  ];
  const env = { ...(node ? { COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" } : {}), ...service.env };
  return [
    `  ${quoted(service.name)}:`,
    ...(service.kind === "build" ? buildLines(service) : [`    image: ${quoted(service.image)}`]),
    ...(workdir ? [`    working_dir: ${quoted(workdir)}`] : []),
    ...(app && command
      ? list("entrypoint", ["sh", "-c", command])
      : [
          ...(service.entrypoint ? list("entrypoint", splitCommand(service.entrypoint)) : []),
          ...(command ? list("command", splitCommand(command)) : []),
        ]),
    ...map("environment", env),
    ...list("env_file", (service.envFiles ?? []).map(relative)),
    ...list("volumes", volumes),
    ...list(
      "ports",
      service.ports.map((port) => String(port)),
    ),
    ...list("depends_on", service.dependsOn),
    ...(service.ready?.command
      ? [
          "    healthcheck:",
          ...list("test", ["CMD", ...service.ready.command], "      "),
          '      interval: "2s"',
          "      retries: 300",
        ]
      : []),
  ];
}

export function generatedCompose(env: ProjectEnvironment): string {
  const services = orderServices(env.services);
  const named = services.flatMap((service) => [
    ...(service.data ? [dataVolume(service)] : []),
    ...(service.kind === "app" && isNodeImage(service.image) ? [modulesVolume(service)] : []),
  ]);
  return [
    "services:",
    ...services.flatMap(serviceLines),
    ...(named.length > 0 ? ["volumes:", ...named.map((name) => `  ${quoted(name)}: {}`)] : []),
    "",
  ].join("\n");
}
