import { describe, expect, it, vi } from "vite-plus/test";
import {
  cachedNotes,
  notesGeneration,
  onNotesReload,
  reloadSessionNotes,
  rememberNotes,
} from "@/lib/session-notes";

describe("session notes", () => {
  it("drops the saved copy and tells every open view when Claude writes the notes", () => {
    rememberNotes("s1", "mine");
    const first = vi.fn();
    const second = vi.fn();
    const stop = onNotesReload("s1", first);
    onNotesReload("s1", second);
    const before = notesGeneration("s1");
    reloadSessionNotes("s1");
    expect(notesGeneration("s1")).toBe(before + 1);
    expect(cachedNotes("s1")).toBeUndefined();
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    stop();
    reloadSessionNotes("s1");
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledTimes(2);
  });
});
