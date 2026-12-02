import type { ProjectEnvironment } from "@native/db/types";

export const dataServices = (env: ProjectEnvironment) =>
  env.services.filter((service) => service.data);

export const stepServices = (env: ProjectEnvironment) =>
  new Set([...(env.taskPrepare ?? []), ...(env.prepare ?? [])].map((step) => step.service));
