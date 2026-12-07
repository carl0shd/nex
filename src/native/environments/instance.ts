export interface EnvInstance {
  label: string;
  prefix: string;
  entryPort: number;
  ownsMacNetwork: boolean;
  ownsProjectFiles: boolean;
  mobilePort: number;
  mobileServePorts: { app: number; preview: number };
}

export const RELEASE_INSTANCE: EnvInstance = {
  label: "1",
  prefix: "nex",
  entryPort: 1355,
  ownsMacNetwork: true,
  ownsProjectFiles: true,
  mobilePort: 1365,
  mobileServePorts: { app: 443, preview: 8443 },
};

// Nex Dev shares the `nex` Colima profile and your project folders with the installed app, so it keeps to
// its own names and ports and leaves `.nex`, port 80, host ports and memory pointers to the installed app.
export const DEV_INSTANCE: EnvInstance = {
  label: "dev",
  prefix: "nexdev",
  entryPort: 1375,
  ownsMacNetwork: false,
  ownsProjectFiles: false,
  mobilePort: 1385,
  mobileServePorts: { app: 10443, preview: 10444 },
};

let current = RELEASE_INSTANCE;

export const envInstance = (): EnvInstance => current;

export function selectEnvInstance(instance: EnvInstance): void {
  current = instance;
}
