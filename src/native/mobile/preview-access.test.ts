import { describe, expect, it } from "vite-plus/test";
import { createPreviewAccess, GRANT_TTL_MS, TICKET_TTL_MS } from "./preview-access";

function setup() {
  let now = 1_000;
  let count = 0;
  const access = createPreviewAccess(
    () => now,
    () => `t${++count}`,
  );
  return { access, advance: (ms: number) => (now += ms) };
}

describe("preview tickets", () => {
  it("are used once and bound to the phone and the task", () => {
    const { access } = setup();
    const ticket = access.issue("d1", "s1");
    const redeemed = access.redeem(ticket);
    expect(redeemed?.grant).toMatchObject({ deviceId: "d1", sessionId: "s1", service: null });
    expect(access.redeem(ticket)).toBeNull();
    expect(access.lookup(redeemed!.token)).toMatchObject({ deviceId: "d1", sessionId: "s1" });
  });

  it("expire after a minute", () => {
    const { access, advance } = setup();
    const ticket = access.issue("d1", "s1");
    advance(TICKET_TTL_MS);
    expect(access.redeem(ticket)).toBeNull();
  });

  it("keep the service picked last, only for their own task", () => {
    const { access } = setup();
    const { token } = access.redeem(access.issue("d1", "s1"))!;
    access.choose(token, "s1", "api");
    expect(access.lookup(token)?.service).toBe("api");
    access.choose(token, "s2", "web");
    expect(access.lookup(token)?.service).toBe("api");
  });

  it("end with their phone and after their time", () => {
    const { access, advance } = setup();
    const pending = access.issue("d1", "s1");
    const { token } = access.redeem(access.issue("d1", "s1"))!;
    const other = access.redeem(access.issue("d2", "s1"))!;
    access.revokeDevice("d1");
    expect(access.lookup(token)).toBeNull();
    expect(access.redeem(pending)).toBeNull();
    expect(access.lookup(other.token)).not.toBeNull();
    advance(GRANT_TTL_MS);
    expect(access.lookup(other.token)).toBeNull();
  });
});
