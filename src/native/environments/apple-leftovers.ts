import { existsSync } from "fs";
import { run, type EnvLog } from "./cli";
import { isNex } from "./labels";
import { parseContainers, parseImages, parseVolumes } from "./parse";

const APPLE_CONTAINER = "/usr/local/bin/container";

export async function removeAppleLeftovers(log: EnvLog): Promise<void> {
  if (!existsSync(APPLE_CONTAINER)) return;
  const status = await run(APPLE_CONTAINER, ["system", "status"]);
  if (status.code !== 0 || !/running/i.test(status.stdout)) return;
  const [containers, volumes, images] = await Promise.all([
    run(APPLE_CONTAINER, ["ls", "--all", "--format", "json"]),
    run(APPLE_CONTAINER, ["volume", "ls", "--format", "json"]),
    run(APPLE_CONTAINER, ["image", "ls", "--format", "json"]),
  ]);
  const ids = parseContainers(containers.stdout)
    .filter((item) => isNex(item.labels))
    .map((item) => item.id);
  if (ids.length > 0) await run(APPLE_CONTAINER, ["delete", "--force", ...ids], { log });
  const names = parseVolumes(volumes.stdout)
    .filter((item) => isNex(item.labels))
    .map((item) => item.name);
  if (names.length > 0) await run(APPLE_CONTAINER, ["volume", "rm", ...names], { log });
  const built = parseImages(images.stdout)
    .filter((item) => isNex(item.labels))
    .map((item) => item.name);
  if (built.length > 0) await run(APPLE_CONTAINER, ["image", "rm", ...built], { log });
  if (ids.length + names.length + built.length > 0) {
    log(
      `Removed what Nex left in Apple container: ${ids.length} containers, ${names.length} volumes`,
    );
  }
}
