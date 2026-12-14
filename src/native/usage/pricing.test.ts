import { describe, expect, it } from "vite-plus/test";
import { costOf, costPartsOf, emptyTokens } from "./pricing";

describe("costPartsOf", () => {
  it("splits a request's cost into the parts that add up to costOf", () => {
    const tokens = {
      ...emptyTokens(),
      input: 1_000,
      output: 2_000,
      cacheWrite5m: 10_000,
      cacheWrite1h: 20_000,
      cacheRead: 200_000,
    };
    const parts = costPartsOf("claude-opus-5-5", "standard", tokens, "2026-12-14");
    expect(parts.cacheRead).toBeCloseTo(0.1);
    expect(parts.cacheWrite).toBeCloseTo(0.0625 + 0.2);
    expect(parts.output).toBeCloseTo(0.05);
    expect(parts.input).toBeCloseTo(0.005);
    const sum = parts.input + parts.output + parts.cacheWrite + parts.cacheRead;
    expect(sum).toBeCloseTo(costOf("claude-opus-5-5", "standard", tokens, "2026-12-14"));
  });
});
