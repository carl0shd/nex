import { describe, expect, it } from "vite-plus/test";
import {
  journalEvents,
  pageMentions,
  parseJournalLine,
  tierFor,
} from "@native/memory/journal-parse";
import type { MemorySource } from "@native/memory/types";

const sourceOf = (brain: string, tier: string | null): MemorySource => ({
  layer: tier === "personal" ? "personal" : tier === "team" ? "workspace" : "project",
  name: brain,
  label: tier === "personal" ? "Personal" : brain.split("/")[1],
});

const options = { sessionId: "s1", claudeSessionId: "c1", sourceOf };

const JOURNAL = [
  '{"at":"2026-12-06T01:29:48.353Z","turn":1,"what":"summary","arrow":"read","brain":"me/memory, me/demo, me/ws","count":1,"source":"startup","label":"personal, project, team"}',
  '{"turn":1,"at":"2026-12-06T01:29:48.488Z"}',
  '{"at":"2026-12-06T01:29:50.509Z","turn":1,"what":"skill","arrow":"read"}',
  '{"at":"2026-12-06T01:29:52.572Z","turn":1,"what":"searched","arrow":"read","words":"codename","count":1,"brain":"me/demo","hits":[{"brain":"me/demo","path":"knowledge/ops/deploys.md","title":"How it deploys"}],"label":"project","call":"toolu_1"}',
  '{"turn":2,"at":"2026-12-06T01:29:53.564Z"}',
  '{"at":"2026-12-06T01:29:57.329Z","turn":2,"what":"saved","arrow":"write","brain":"me/demo","path":"knowledge/ops/postgres-17.md","title":"Database is Postgres 17","kind":"knowledge","subkind":"context","label":"project","call":"toolu_2"}',
  '{"at":"2026-12-06T01:41:33.255Z","turn":3,"what":"recalled","arrow":"read","brain":"me/memory","count":1,"hits":[{"brain":"me/memory","path":"knowledge/me/tables.md","title":"Prefers tables","id":"01M"}],"label":"personal"}',
  '{"at":"2026-12-06T01:41:34.000Z","turn":3,"what":"opened","arrow":"read","brain":"me/demo","path":"knowledge/ops/deploys.md","title":"How it deploys","label":"project","call":"toolu_3"}',
].join("\n");

describe("parseJournalLine", () => {
  it("reads an entry and skips turn markers and broken lines", () => {
    expect(parseJournalLine('{"turn":1,"at":"x"}')).toBeNull();
    expect(parseJournalLine("{oops")).toBeNull();
    const entry = parseJournalLine(JOURNAL.split("\n")[3]);
    expect(entry?.what).toBe("searched");
    expect(entry?.hits).toHaveLength(1);
    expect(entry?.call).toBe("toolu_1");
  });
});

describe("tierFor", () => {
  it("matches each memory to its own label", () => {
    const entry = { brain: "me/memory, me/demo, me/ws", label: "personal, project, team" };
    expect(tierFor(entry, "me/ws")).toBe("team");
    expect(tierFor({ brain: "me/demo", label: "project" }, "me/demo")).toBe("project");
  });
});

describe("journalEvents", () => {
  const events = journalEvents(JOURNAL, options);

  it("turns reads into recalled events and writes into saved ones", () => {
    expect(events.map((event) => event.kind)).toEqual([
      "recalled",
      "saved",
      "recalled",
      "recalled",
    ]);
  });

  it("keeps the hits with their source", () => {
    const [searched, saved, recalled] = events;
    expect(searched.kind === "recalled" && searched.hits[0].title).toBe("How it deploys");
    expect(saved.kind === "saved" && saved.hit.path).toBe("knowledge/ops/postgres-17.md");
    expect(saved.kind === "saved" && saved.hit.source.layer).toBe("project");
    expect(recalled.kind === "recalled" && recalled.hits[0].source.label).toBe("Personal");
  });

  it("gives stable ids from the line", () => {
    expect(events[0].id).toBe("c1:3");
    expect(journalEvents(JOURNAL, options).map((event) => event.id)).toEqual(
      events.map((event) => event.id),
    );
  });

  it("drops a line repeated by a second copy of the hooks", () => {
    const doubled = `${JOURNAL}\n${JOURNAL.split("\n")[3].replace("52.572", "52.601")}`;
    expect(journalEvents(doubled, options)).toHaveLength(events.length);
  });

  it("skips a search that found nothing", () => {
    const empty =
      '{"at":"2026-12-06T01:29:52.572Z","turn":1,"what":"searched","words":"x","count":0,"brain":"me/demo","hits":[],"label":"project","call":"t"}';
    expect(journalEvents(empty, options)).toEqual([]);
  });
});

describe("pageMentions", () => {
  it("finds every turn that read or wrote one memory", () => {
    const mentions = pageMentions(JOURNAL, "c1", {
      brain: "me/demo",
      path: "knowledge/ops/deploys.md",
    });
    expect(mentions).toHaveLength(2);
    expect(mentions.every((mention) => !mention.wrote)).toBe(true);
    const saved = pageMentions(JOURNAL, "c1", {
      brain: "me/demo",
      path: "knowledge/ops/postgres-17.md",
    });
    expect(saved).toEqual([{ claudeSessionId: "c1", at: "2026-12-06T01:29:57.329Z", wrote: true }]);
  });
});
