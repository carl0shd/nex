import { describe, expect, it } from "vite-plus/test";
import { countAddedLines, parseRawNumstat, sumTotals } from "@native/git/diff-totals";

const RAW_NUMSTAT = [
  ":100644 100644 c930212 993580f M",
  "bin.dat",
  ":100644 100644 96cc558 1c5a36f R097",
  "big.txt",
  "moved.txt",
  ":100644 100644 de98044 a7bc997 M",
  "one.txt",
  ":100644 100644 2fa992c 1385f26 M",
  "sp ace.txt",
  ":100644 000000 b77b4eb 0000000 D",
  "two.txt",
  ":000000 100644 0000000 1385f26 A",
  ":odd\tname",
  "-\t-\tbin.dat",
  "1\t0\t",
  "big.txt",
  "moved.txt",
  "2\t1\tone.txt",
  "1\t1\tsp ace.txt",
  "0\t2\ttwo.txt",
  "3\t0\t:odd\tname",
  "",
].join("\0");

describe("worktree totals", () => {
  it("reads statuses and counts from raw and numstat records", () => {
    expect(parseRawNumstat(RAW_NUMSTAT)).toEqual([
      { path: "bin.dat", status: "M", added: 0, removed: 0 },
      { path: "moved.txt", status: "M", added: 1, removed: 0 },
      { path: "one.txt", status: "M", added: 2, removed: 1 },
      { path: "sp ace.txt", status: "M", added: 1, removed: 1 },
      { path: "two.txt", status: "D", added: 0, removed: 2 },
      { path: ":odd\tname", status: "A", added: 3, removed: 0 },
    ]);
    expect(parseRawNumstat("")).toEqual([]);
  });

  it("counts lines the way a new file's patch does", () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    expect(countAddedLines(bytes(""))).toBe(0);
    expect(countAddedLines(bytes("one\ntwo\n"))).toBe(2);
    expect(countAddedLines(bytes("one\ntwo"))).toBe(2);
    expect(countAddedLines(bytes("\n"))).toBe(1);
    expect(countAddedLines(bytes("z\0bin\n"))).toBe(0);
  });

  it("adds up every file", () => {
    const files = parseRawNumstat(RAW_NUMSTAT);
    expect(sumTotals(files)).toEqual({ added: 7, removed: 4, files, tooLarge: false });
    expect(sumTotals(files, true).tooLarge).toBe(true);
  });
});
