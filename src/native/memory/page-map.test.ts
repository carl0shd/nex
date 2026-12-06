import { describe, expect, it } from "vite-plus/test";
import { cleanBody, errorCopy, mergeHits, searchHit } from "@native/memory/page-map";
import type { MemoryHit } from "@native/memory/types";

const source = { layer: "project" as const, name: "me/shop", label: "shop" };

describe("cleanBody", () => {
  it("drops the see also and changelog sections", () => {
    const body =
      "The database is Postgres 17.\n\n## See also\n\n- [Deploys](./deploys.md)\n\n## Changelog\n";
    expect(cleanBody(body)).toBe("The database is Postgres 17.");
  });

  it("keeps other sections", () => {
    const body = "Intro.\n\n## Why\n\nBecause.\n\n## Changelog\n- x";
    expect(cleanBody(body)).toBe("Intro.\n\n## Why\n\nBecause.");
  });

  it("drops a heading that repeats the title", () => {
    expect(cleanBody("# Seats\n\nBilled monthly.", "Seats")).toBe("Billed monthly.");
  });
});

describe("searchHit", () => {
  it("maps a search result", () => {
    const hit = searchHit(
      {
        brain: "me/shop",
        path: "k/a.md",
        title: "A",
        touched: "2026-11-28",
        created: "2026-11-01",
      },
      () => source,
    );
    expect(hit).toEqual({
      brain: "me/shop",
      path: "k/a.md",
      title: "A",
      source,
      updatedAt: "2026-11-28",
    });
  });

  it("skips a result without a place", () => {
    expect(searchHit({ title: "x" }, () => source)).toBeNull();
    expect(searchHit(null, () => source)).toBeNull();
  });
});

describe("mergeHits", () => {
  const hit = (brain: string, path: string): MemoryHit => ({
    brain,
    path,
    title: path,
    source,
    updatedAt: null,
  });

  it("takes the best result of each memory first", () => {
    const merged = mergeHits(
      [
        [hit("a", "1"), hit("a", "2")],
        [hit("b", "1"), hit("b", "2"), hit("b", "3")],
      ],
      4,
    );
    expect(merged.map((item) => `${item.brain}${item.path}`)).toEqual(["a1", "b1", "a2", "b2"]);
  });

  it("drops duplicates", () => {
    expect(mergeHits([[hit("a", "1")], [hit("a", "1")]], 5)).toHaveLength(1);
  });
});

describe("errorCopy", () => {
  it("never shows the tool's own words", () => {
    expect(errorCopy("not_found")).toBe("This memory isn’t there anymore.");
    expect(errorCopy("whatever")).toBe("Something went wrong with memory.");
    expect(errorCopy(null)).not.toMatch(/kioku|brain|page|tier/i);
  });
});
