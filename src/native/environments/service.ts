import { join } from "path";
import { runOk, type EnvLog } from "./cli";
import { dockerEngine, hasLegacyMachine, openEngineApp, removeLegacyMachine } from "./docker";
import { envInstance } from "./instance";
import { NEX_DOMAIN } from "./labels";
import { refreshNexAddresses, registerAddressCommands } from "./nex-dns";
import { adminAppleScript } from "./parse";
import { envDir, log } from "./env-log";
import { blockedPorts } from "./proxy";
import { taskEnvironments } from "./task-env";
import type { EnvironmentStatus } from "./types";

const ADMIN_TIMEOUT_MS = 10 * 60_000;

let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

async function runAsAdmin(commands: readonly (readonly string[])[], output: EnvLog) {
  if (commands.length === 0) return;
  await runOk("osascript", ["-e", adminAppleScript(commands)], {
    log: output,
    timeoutMs: ADMIN_TIMEOUT_MS,
  });
}

export async function getEnvironmentStatus(): Promise<EnvironmentStatus> {
  const engine = await dockerEngine(true);
  const tasks = taskEnvironments().filter((task) => task.status !== "none");
  const owned = envInstance().ownsMacNetwork;
  return {
    engine: {
      installed: engine !== null,
      running: engine?.running ?? false,
      label: engine?.label ?? null,
      app: engine?.app ?? null,
      version: engine?.version ?? null,
    },
    dns: { domain: NEX_DOMAIN, owned, registered: !owned || refreshNexAddresses() },
    blockedPorts: blockedPorts(),
    usage: {
      tasks: tasks.length,
      running: tasks.filter((task) => task.status !== "paused" && task.status !== "failed").length,
    },
    legacyMachine: hasLegacyMachine(),
  };
}

export function repairAddresses(): Promise<void> {
  return exclusive(async () => {
    if (!envInstance().ownsMacNetwork || refreshNexAddresses()) return;
    log("Registering .nex addresses");
    await runAsAdmin(await registerAddressCommands(join(envDir(), "resolver")), log);
    if (!refreshNexAddresses()) throw new Error(".nex addresses didn’t register.");
  });
}

export const openDockerApp = () => openEngineApp();

export function removeOldMachine(): Promise<void> {
  return exclusive(async () => {
    log("Removing Nex's old Colima machine");
    await removeLegacyMachine(log);
  });
}
