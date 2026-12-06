import { join } from "path";

export const KIOKU_VERSION = "0.7.5";

export const KIOKU_RELEASE_URL = `https://github.com/monoku/kioku/releases/download/v${KIOKU_VERSION}`;

export const KIOKU_ASSETS = {
  entry: {
    name: "kioku.mjs",
    sha256: "5defaf2a9ebff399bac5b606ddba696159bce28f271f9a646ad0d504cdbccd78",
  },
  plugin: {
    name: "kioku-plugin.tar.gz",
    sha256: "8fd0fd2f5b978fddff26697e8eb3a1844aa0d72c34672843f90e3424543482d3",
  },
} as const;

export interface MemoryLayout {
  home: string;
  stateDir: string;
  sessionsDir: string;
  brainsDir: string;
  installDir: string;
  versionDir: string;
  versionEntry: string;
  current: string;
  entry: string;
  pluginDir: string;
  binDir: string;
  launcher: string;
}

export function memoryLayout(nexDir: string, version: string = KIOKU_VERSION): MemoryLayout {
  const home = join(nexDir, "memory");
  const stateDir = join(home, ".kioku");
  const installDir = join(nexDir, "kioku");
  const versionDir = join(installDir, "versions", version);
  const current = join(installDir, "current");
  const binDir = join(installDir, "bin");
  return {
    home,
    stateDir,
    sessionsDir: join(stateDir, "sessions"),
    brainsDir: join(stateDir, "brains"),
    installDir,
    versionDir,
    versionEntry: join(versionDir, "kioku.mjs"),
    current,
    entry: join(current, "kioku.mjs"),
    pluginDir: join(current, "plugin"),
    binDir,
    launcher: join(binDir, "kioku"),
  };
}

export const brainFolder = (layout: Pick<MemoryLayout, "brainsDir">, brain: string) =>
  join(layout.brainsDir, ...brain.split("/"));

export const shellQuote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

export function launcherScript(execPath: string, entry: string): string {
  return [
    "#!/bin/sh",
    `ELECTRON_RUN_AS_NODE=1 exec ${shellQuote(execPath)} ${shellQuote(entry)} "$@"`,
    "",
  ].join("\n");
}

export function assetUrl(name: string): string {
  return `${KIOKU_RELEASE_URL}/${name}`;
}
