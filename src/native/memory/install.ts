import { createHash, randomUUID } from "crypto";
import { existsSync } from "fs";
import { chmod, mkdir, readFile, rename, rm, symlink, writeFile } from "fs/promises";
import { join, relative } from "path";
import { net } from "electron";
import { kioku, memoryPaths } from "@native/memory/kioku";
import { KIOKU_ASSETS, KIOKU_VERSION, assetUrl, launcherScript } from "@native/memory/layout";
import type { MemorySetupState } from "@native/memory/types";

export class InstallError extends Error {}

export function isInstalled(): boolean {
  const paths = memoryPaths();
  return existsSync(paths.entry) && existsSync(paths.pluginDir);
}

export async function writeLauncher(): Promise<void> {
  const paths = memoryPaths();
  const script = launcherScript(process.execPath, paths.entry);
  const current = await readFile(paths.launcher, "utf8").catch(() => null);
  if (current === script) return;
  await mkdir(paths.binDir, { recursive: true });
  await writeFile(paths.launcher, script, { mode: 0o755 });
  await chmod(paths.launcher, 0o755);
}

const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");

async function download(name: string): Promise<Buffer> {
  const response = await net.fetch(assetUrl(name)).catch(() => null);
  if (!response?.ok) {
    throw new InstallError("Nex couldn’t download memory. Check your connection and try again.");
  }
  return Buffer.from(await response.arrayBuffer());
}

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

async function pointCurrent(installDir: string, versionDir: string) {
  const temporary = join(installDir, `current-${randomUUID()}`);
  await symlink(relative(installDir, versionDir), temporary);
  await rename(temporary, join(installDir, "current"));
}

export async function installKioku(progress: (state: MemorySetupState) => void): Promise<string> {
  const paths = memoryPaths();
  const scratch = join(paths.installDir, `.download-${randomUUID()}`);
  await mkdir(scratch, { recursive: true });
  try {
    progress({ step: "download", detail: "Downloading memory…" });
    const entry = await download(KIOKU_ASSETS.entry.name);
    const plugin = await download(KIOKU_ASSETS.plugin.name);
    progress({ step: "verify", detail: `Checking ${megabytes(entry.length + plugin.length)}…` });
    if (
      sha256(entry) !== KIOKU_ASSETS.entry.sha256 ||
      sha256(plugin) !== KIOKU_ASSETS.plugin.sha256
    ) {
      throw new InstallError(
        "The download didn’t match what Nex expects, so nothing was installed.",
      );
    }
    progress({ step: "install", detail: "Installing…" });
    const archive = join(scratch, KIOKU_ASSETS.plugin.name);
    await writeFile(archive, plugin);
    await mkdir(paths.versionDir, { recursive: true });
    await writeFile(paths.versionEntry, entry);
    await kioku(["update", "--prepare", "--archive", archive], {
      cwd: paths.installDir,
      entry: paths.versionEntry,
      write: true,
      timeoutMs: 120_000,
    }).catch(() => {
      throw new InstallError("Nex couldn’t put memory in place. Try again.");
    });
    await pointCurrent(paths.installDir, paths.versionDir);
    await writeLauncher();
    return KIOKU_VERSION;
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
