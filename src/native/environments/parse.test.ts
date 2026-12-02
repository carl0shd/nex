import { describe, expect, it } from "vite-plus/test";
import { nexLabels } from "@native/environments/labels";
import {
  adminAppleScript,
  friendlyError,
  gbFromBytes,
  memoryChoices,
  parseContainers,
  parseImages,
  parseVolumes,
} from "@native/environments/parse";

const CONTAINERS = JSON.stringify([
  {
    id: "buildkit",
    configuration: {
      id: "buildkit",
      labels: { "com.apple.container.resource.role": "builder" },
    },
    status: {
      state: "running",
      networks: [{ hostname: "buildkit", ipv4Address: "192.168.64.2/24", network: "default" }],
    },
  },
  {
    id: "nex-check-1",
    configuration: {
      id: "nex-check-1",
      labels: { nex: "1", "nex.check": "1" },
      dns: { nameservers: [], searchDomains: ["check.nexsvc"] },
      image: { reference: "docker.io/library/nex-shop-web:abc" },
    },
    status: { state: "stopped", networks: [] },
  },
]);

describe("parseContainers", () => {
  it("reads id, state, labels, image, the first IPv4 address and the DNS search domains", () => {
    expect(parseContainers(CONTAINERS)).toEqual([
      {
        id: "buildkit",
        state: "running",
        labels: { "com.apple.container.resource.role": "builder" },
        ip: "192.168.64.2",
        searchDomains: [],
        image: null,
      },
      {
        id: "nex-check-1",
        state: "stopped",
        labels: { nex: "1", "nex.check": "1" },
        ip: null,
        searchDomains: ["check.nexsvc"],
        image: "docker.io/library/nex-shop-web:abc",
      },
    ]);
  });

  it("tolerates junk", () => {
    expect(parseContainers("Error: no such container")).toEqual([]);
  });
});

describe("other listings", () => {
  it("reads volume names and labels", () => {
    const json = JSON.stringify([
      { id: "db", configuration: { name: "db", labels: { nex: "1" }, sizeInBytes: 1 } },
    ]);
    expect(parseVolumes(json)).toEqual([
      { name: "db", labels: { nex: "1" }, source: null, sizeInBytes: 1 },
    ]);
  });

  it("reads image names and labels", () => {
    expect(
      parseImages(
        JSON.stringify([
          {
            configuration: { name: "docker.io/library/nex-shop-web:abc" },
            variants: [
              {
                config: {
                  created: "2026-11-25T19:00:00Z",
                  config: { Labels: { nex: "1", "nex.build": "x" } },
                },
              },
            ],
          },
          { configuration: { name: "docker.io/library/alpine:3.20" }, variants: [{}] },
        ]),
      ),
    ).toEqual([
      {
        name: "docker.io/library/nex-shop-web:abc",
        labels: { nex: "1", "nex.build": "x" },
        created: Date.parse("2026-11-25T19:00:00Z"),
      },
      { name: "docker.io/library/alpine:3.20", labels: {}, created: 0 },
    ]);
  });

  it("labels everything Nex creates", () => {
    expect(nexLabels({ "nex.task": "t1" })).toEqual(["--label", "nex=1", "--label", "nex.task=t1"]);
  });
});

describe("memory", () => {
  it("rounds bytes to tenths of a GB", () => {
    expect(gbFromBytes(8589934592)).toBe(8);
    expect(gbFromBytes(6442450944)).toBe(6);
  });

  it("offers only what fits in three quarters of the Mac", () => {
    expect(memoryChoices(32)).toEqual([4, 8, 12, 16]);
    expect(memoryChoices(16)).toEqual([4, 8, 12]);
    expect(memoryChoices(8)).toEqual([4]);
    expect(memoryChoices(4)).toEqual([4]);
  });
});

describe("adminAppleScript", () => {
  it("quotes every argument for the shell and chains commands", () => {
    expect(
      adminAppleScript([
        ["/usr/sbin/installer", "-pkg", "/tmp/it's.pkg"],
        ["/usr/local/bin/container", "system", "dns", "create", "nex"],
      ]),
    ).toBe(
      `do shell script "'/usr/sbin/installer' '-pkg' '/tmp/it'\\\\''s.pkg' && '/usr/local/bin/container' 'system' 'dns' 'create' 'nex'" with administrator privileges`,
    );
  });

  it("escapes double quotes for AppleScript", () => {
    expect(adminAppleScript([["/bin/echo", 'a "b"']])).toBe(
      `do shell script "'/bin/echo' 'a \\"b\\"'" with administrator privileges`,
    );
  });
});

describe("friendlyError", () => {
  it("explains a closed password dialog", () => {
    expect(friendlyError("execution error: User canceled. (-128)")).toBe(
      "The password dialog was closed.",
    );
  });

  it("keeps the last line without the Error prefix", () => {
    expect(friendlyError("building\nError: failed to fetch image\n")).toBe("failed to fetch image");
    expect(friendlyError("")).toBe("Something went wrong. The log has the details.");
  });

  it("names a missing mount path relative to the task", () => {
    expect(
      friendlyError(
        "Error: path '/Users/me/app/.worktrees/fix-login/triton/hocuspocus/src' does not exist",
      ),
    ).toBe("triton/hocuspocus/src isn’t in this task’s files, so it can’t be mounted.");
  });

  it("reads the description out of a Cocoa error", () => {
    const raw = `#1 fetching\nError: unknown: "Error Domain=NSCocoaErrorDomain Code=4 "“${"ab".repeat(32)}” couldn’t be moved." UserInfo={NSUserStringVariant=(\n    Move\n), NSFilePath=/x}"`;
    expect(friendlyError(raw)).toBe("“abababab…” couldn’t be moved.");
  });
});
