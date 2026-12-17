import { appendFileSync, mkdirSync } from "fs";
import { join } from "path";
import { getNexDir } from "@native/paths";
import type { EnvLog } from "./cli";

export const envDir = () => join(getNexDir(), "environments");
export const environmentLogPath = () => join(envDir(), "environments.log");

export const log: EnvLog = (line) => {
  try {
    appendFileSync(environmentLogPath(), `${line}\n`);
  } catch {
    mkdirSync(envDir(), { recursive: true });
    appendFileSync(environmentLogPath(), `${line}\n`);
  }
};
