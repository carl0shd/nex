import { afterEach, describe, expect, it } from "vite-plus/test";
import { DEV_INSTANCE, RELEASE_INSTANCE, selectEnvInstance } from "./instance";
import { isNex, nexLabels } from "./labels";
import { composeContainer, composeProject } from "./compose-plan";

describe("environment instances", () => {
  afterEach(() => selectEnvInstance(RELEASE_INSTANCE));

  it("keeps the installed app's names and labels", () => {
    expect(composeProject("fix-login")).toBe("nex-fix-login");
    expect(composeContainer("fix-login", "db")).toBe("nex-fix-login-db-1");
    expect(nexLabels()).toEqual(["--label", "nex=1"]);
  });

  it("gives Nex Dev its own compose projects and labels", () => {
    selectEnvInstance(DEV_INSTANCE);
    expect(composeProject("fix-login")).toBe("nexdev-fix-login");
    expect(composeContainer("fix-login", "db")).toBe("nexdev-fix-login-db-1");
    expect(nexLabels()).toEqual(["--label", "nex=dev"]);
    expect(isNex({ nex: "dev" })).toBe(true);
    expect(isNex({ nex: "1" })).toBe(false);
  });

  it("keeps the mobile ports of Nex Dev apart from the installed app's", () => {
    const ports = (instance: typeof RELEASE_INSTANCE) => [
      instance.mobilePort,
      instance.mobilePort + 1,
      instance.mobileServePorts.app,
      instance.mobileServePorts.preview,
    ];
    const release = ports(RELEASE_INSTANCE);
    expect(ports(DEV_INSTANCE).some((port) => release.includes(port))).toBe(false);
    expect(RELEASE_INSTANCE.mobilePort).toBeGreaterThan(RELEASE_INSTANCE.entryPort + 9);
    expect(DEV_INSTANCE.mobilePort).toBeGreaterThan(DEV_INSTANCE.entryPort + 9);
  });
});
