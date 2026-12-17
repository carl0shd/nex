import { describe, expect, it } from "vite-plus/test";
import { adminAppleScript, friendlyError } from "@native/environments/parse";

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
