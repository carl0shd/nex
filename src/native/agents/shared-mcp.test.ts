import { describe, expect, it } from "vite-plus/test";
import { missingServers } from "./shared-mcp";

describe("missingServers", () => {
  it("keeps the home servers the account doesn't define", () => {
    expect(
      missingServers(
        { github: { type: "http" }, notion: { type: "http" } },
        { notion: { type: "stdio" } },
      ),
    ).toEqual({ github: { type: "http" } });
  });

  it("returns null when the account already has them all", () => {
    expect(missingServers({ github: {} }, { github: {} })).toBeNull();
    expect(missingServers({}, {})).toBeNull();
  });
});
