import { describe, expect, it, vi } from "vite-plus/test";
import { cachedNotes, onNotesReload, reloadSessionNotes, rememberNotes } from "@/lib/session-notes";

describe("session notes", () => {
  it("drops the saved copy and tells every open view when Claude writes the notes", () => {
    rememberNotes("s1", "mine");
    const first = vi.fn();
    const second = vi.fn();
    const stop = onNotesReload("s1", first);
    onNotesReload("s1", second);
    reloadSessionNotes("s1");
    expect(cachedNotes("s1")).toBeUndefined();
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    stop();
    reloadSessionNotes("s1");
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledTimes(2);
  });
});
