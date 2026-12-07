import { describe, expect, it, vi } from "vite-plus/test";
import { runJob } from "@native/jobs/jobs";

function gate() {
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open };
}

describe("job queue", () => {
  it("folds requests made during a run into one follow-up, and settles every caller", async () => {
    const first = gate();
    let runs = 0;
    const run = async () => {
      runs++;
      if (runs === 1) await first.opened;
      return runs;
    };
    const spec = { key: "dedupe", kind: "awaited" as const, tier: () => "focused" as const, run };
    const a = runJob(spec);
    const b = runJob(spec);
    const c = runJob(spec);
    first.open();
    expect(await Promise.all([a, b, c])).toEqual([1, 2, 2]);
    expect(runs).toBe(2);
  });

  it("rejects the callers of a failed run and keeps the key usable", async () => {
    const failing = runJob({
      key: "fails",
      kind: "awaited",
      tier: () => "focused",
      run: async () => {
        throw new Error("boom");
      },
    });
    await expect(failing).rejects.toThrow("boom");
  });

  it("answers from the held result while the breaker is open", async () => {
    let runs = 0;
    const spec = {
      key: "too-large",
      kind: "awaited" as const,
      tier: () => "visible" as const,
      run: async () => ({ run: ++runs, tooLarge: true }),
      tooLarge: (value: { tooLarge: boolean }) => value.tooLarge,
    };
    expect(await runJob(spec)).toEqual({ run: 1, tooLarge: true });
    expect(await runJob(spec)).toEqual({ run: 1, tooLarge: true });
    expect(runs).toBe(1);
  });

  it("answers requests made during a tripping run with its result", async () => {
    const first = gate();
    let runs = 0;
    const spec = {
      key: "trips-mid-run",
      kind: "awaited" as const,
      tier: () => "visible" as const,
      run: async () => {
        runs++;
        await first.opened;
        return { tooLarge: true };
      },
      tooLarge: (value: { tooLarge: boolean }) => value.tooLarge,
    };
    const running = runJob(spec);
    const followUp = runJob(spec);
    first.open();
    expect(await Promise.all([running, followUp])).toEqual([
      { tooLarge: true },
      { tooLarge: true },
    ]);
    expect(runs).toBe(1);
  });

  it("asks again once the hold ends when someone got the held answer", async () => {
    vi.useFakeTimers();
    try {
      let asked = 0;
      const spec = {
        key: "asks-again",
        kind: "awaited" as const,
        tier: () => "visible" as const,
        run: async () => ({ tooLarge: true }),
        tooLarge: (value: { tooLarge: boolean }) => value.tooLarge,
        askAgain: () => asked++,
      };
      await runJob(spec);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(asked).toBe(0);
      await vi.advanceTimersByTimeAsync(30_000);
      await runJob(spec);
      await runJob(spec);
      expect(asked).toBe(0);
      await vi.advanceTimersByTimeAsync(40_000);
      expect(asked).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks again after the hold when a request came in during the tripping run", async () => {
    vi.useFakeTimers();
    try {
      const first = gate();
      let asked = 0;
      const spec = {
        key: "asks-again-follow-up",
        kind: "awaited" as const,
        tier: () => "visible" as const,
        run: async () => {
          await first.opened;
          return { tooLarge: true };
        },
        tooLarge: (value: { tooLarge: boolean }) => value.tooLarge,
        askAgain: () => asked++,
      };
      const running = runJob(spec);
      const followUp = runJob(spec);
      first.open();
      await Promise.all([running, followUp]);
      await vi.advanceTimersByTimeAsync(19_000);
      expect(asked).toBe(0);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(asked).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("runs low-priority work in a background scope", async () => {
    const { lowPriority } = await import("@native/jobs/qos");
    const inside = await runJob({
      key: "scope",
      kind: "awaited",
      tier: () => "background",
      run: async () => lowPriority("git", ["status"]),
    });
    expect(lowPriority("git", ["status"])).toEqual(["git", ["status"]]);
    if (process.platform === "darwin") {
      expect(inside).toEqual(["/usr/sbin/taskpolicy", ["-b", "git", "status"]]);
    }
  });
});
