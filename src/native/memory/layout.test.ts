import { describe, expect, it } from "vite-plus/test";
import {
  assetUrl,
  brainFolder,
  launcherScript,
  memoryLayout,
  shellQuote,
} from "@native/memory/layout";

describe("memoryLayout", () => {
  it("keeps the install and the memories inside Nex's folder", () => {
    const layout = memoryLayout("/Users/me/.nex", "0.7.5");
    expect(layout.home).toBe("/Users/me/.nex/memory");
    expect(layout.sessionsDir).toBe("/Users/me/.nex/memory/.kioku/sessions");
    expect(layout.versionEntry).toBe("/Users/me/.nex/kioku/versions/0.7.5/kioku.mjs");
    expect(layout.entry).toBe("/Users/me/.nex/kioku/current/kioku.mjs");
    expect(layout.pluginDir).toBe("/Users/me/.nex/kioku/current/plugin");
    expect(layout.launcher).toBe("/Users/me/.nex/kioku/bin/kioku");
  });

  it("finds a memory's folder from its name", () => {
    const layout = memoryLayout("/n");
    expect(brainFolder(layout, "me/memory")).toBe("/n/memory/.kioku/brains/me/memory");
  });
});

describe("launcherScript", () => {
  it("runs the entry with Electron's Node and passes every argument", () => {
    const script = launcherScript("/Applications/Nex.app/Contents/MacOS/Nex", "/n/kioku.mjs");
    expect(script).toBe(
      "#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec '/Applications/Nex.app/Contents/MacOS/Nex' '/n/kioku.mjs' \"$@\"\n",
    );
    expect(script).not.toContain("KIOKU_BIN");
  });

  it("quotes paths with spaces and quotes", () => {
    expect(shellQuote("/a b/it's")).toBe("'/a b/it'\\''s'");
  });
});

describe("assetUrl", () => {
  it("points at the pinned release", () => {
    expect(assetUrl("kioku.mjs")).toBe(
      "https://github.com/monoku/kioku/releases/download/v0.7.5/kioku.mjs",
    );
  });
});
