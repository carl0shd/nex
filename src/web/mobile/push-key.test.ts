import { describe, expect, it } from "vite-plus/test";
import { keyBytes, sameKey } from "./push-key";

describe("push keys", () => {
  it("decodes base64url without padding", () => {
    expect([...keyBytes("AQID")]).toEqual([1, 2, 3]);
    expect([...keyBytes("-_8")]).toEqual([251, 255]);
    expect(keyBytes("B".repeat(87))).toHaveLength(65);
  });

  it("compares the key a subscription was made with", () => {
    const key = keyBytes("AQID");
    expect(sameKey(new Uint8Array([1, 2, 3]).buffer, key)).toBe(true);
    expect(sameKey(new Uint8Array([1, 2, 4]).buffer, key)).toBe(false);
    expect(sameKey(new Uint8Array([1, 2]).buffer, key)).toBe(false);
    expect(sameKey(null, key)).toBe(false);
  });
});
