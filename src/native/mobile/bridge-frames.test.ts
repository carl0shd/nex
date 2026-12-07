import { describe, expect, it } from "vite-plus/test";
import {
  MAX_FRAME_BYTES,
  parseClientFrame,
  phoneFileUrl,
  rewriteNexFileUrls,
  serializeFrame,
  tailTranscript,
} from "./bridge-frames";

describe("phone bridge frames", () => {
  it("reads calls, watches and visibility", () => {
    expect(parseClientFrame('{"t":"call","id":1,"method":"getSessions","args":[]}')).toEqual({
      t: "call",
      id: 1,
      method: "getSessions",
      args: [],
      stop: false,
    });
    expect(
      parseClientFrame('{"t":"call","id":2,"method":"watchTranscript","args":["t1"],"stop":true}'),
    ).toMatchObject({ stop: true, args: ["t1"] });
    expect(parseClientFrame('{"t":"call","id":3,"method":"agentStates"}')).toMatchObject({
      args: [],
    });
    expect(parseClientFrame('{"t":"watch","sessionIds":["s1","s2"]}')).toEqual({
      t: "watch",
      sessionIds: ["s1", "s2"],
    });
    expect(parseClientFrame('{"t":"visible","visible":false}')).toEqual({
      t: "visible",
      visible: false,
    });
  });

  it("drops bad frames", () => {
    expect(parseClientFrame("{")).toBeNull();
    expect(parseClientFrame("null")).toBeNull();
    expect(parseClientFrame("[]")).toBeNull();
    expect(parseClientFrame('{"t":"exec","cmd":"ls"}')).toBeNull();
    expect(parseClientFrame('{"t":"call","id":"1","method":"x"}')).toBeNull();
    expect(parseClientFrame('{"t":"call","id":1.5,"method":"x"}')).toBeNull();
    expect(parseClientFrame('{"t":"call","id":1,"method":"x","args":"y"}')).toBeNull();
    expect(parseClientFrame('{"t":"watch","sessionIds":[1]}')).toBeNull();
    const many = JSON.stringify({ t: "watch", sessionIds: Array.from({ length: 51 }, String) });
    expect(parseClientFrame(many)).toBeNull();
    expect(parseClientFrame('{"t":"visible","visible":"yes"}')).toBeNull();
  });

  it("drops oversize frames", () => {
    const big = JSON.stringify({
      t: "call",
      id: 1,
      method: "x",
      args: ["a".repeat(MAX_FRAME_BYTES)],
    });
    expect(parseClientFrame(big)).toBeNull();
  });

  it("writes results and events", () => {
    expect(JSON.parse(serializeFrame({ t: "result", id: 1, ok: false, error: "No" }))).toEqual({
      t: "result",
      id: 1,
      ok: false,
      error: "No",
    });
  });

  it("turns Nex file addresses into phone paths", () => {
    expect(phoneFileUrl("/Users/me/a%20b/x.png")).toBe("/nex-file/Users/me/a%20b/x.png");
    expect(phoneFileUrl("/Users/me/a b/x#1.png")).toBe("/nex-file/Users/me/a%20b/x%231.png");
    expect(
      rewriteNexFileUrls({
        name: "chat",
        files: [{ url: "nex-file:///Users/me/a%20b/x.png", size: 3 }],
        note: "nex-file is a scheme",
        at: null,
      }),
    ).toEqual({
      name: "chat",
      files: [{ url: "/nex-file/Users/me/a%20b/x.png", size: 3 }],
      note: "nex-file is a scheme",
      at: null,
    });
    expect(rewriteNexFileUrls("nex-file:///x.png")).toBe("/nex-file/x.png");
    expect(rewriteNexFileUrls(3)).toBe(3);
  });

  it("sends a long transcript's newest entries only", () => {
    const entries = Array.from({ length: 10 }, (_, index) => ({
      uuid: `e${index}`,
      text: "x".repeat(90),
    }));
    const chunk = { path: "/t.jsonl", offset: 900, reset: true, entries };
    const tail = tailTranscript(chunk, 350) as typeof chunk;
    expect(tail.entries.map((entry) => entry.uuid)).toEqual(["e7", "e8", "e9"]);
    expect(tail).toMatchObject({ path: "/t.jsonl", offset: 900, reset: true });
    expect(tailTranscript(chunk, 1_000_000)).toBe(chunk);
    const huge = { ...chunk, entries: [{ uuid: "big", text: "x".repeat(1000) }] };
    expect(tailTranscript(huge, 10)).toBe(huge);
    expect(tailTranscript(null)).toBeNull();
  });
});
