import type { RefObject } from "react";
import type { TerminalHandle } from "@/components/terminal/terminal-surface";
import { keepTerminalSnapshot, takeTerminalSnapshot } from "@/lib/terminal-snapshots";
import { takeUnseen, type PtyMark, type PtyReplay } from "@native/pty/scrollback";

export interface PtyLink {
  open: (windowVisible: boolean) => Promise<void>;
  setWindowVisible: (visible: boolean) => void;
  close: () => void;
}

const markOf = ({ epoch, end }: PtyReplay): PtyMark => ({ epoch, end });

export function createPtyLink(
  terminalId: string,
  surfaceRef: RefObject<TerminalHandle | null>,
): PtyLink {
  let seen: PtyMark | null = null;
  let generation = 0;
  let attached = false;
  let opened = false;
  let stopListening: (() => void) | null = null;

  const show = (data: string, mark: PtyMark) => {
    const next = takeUnseen(seen, data, mark);
    seen = next.seen;
    if (next.fresh) surfaceRef.current?.write(next.fresh);
  };

  const detach = () => {
    generation++;
    stopListening?.();
    stopListening = null;
    if (!attached) return;
    attached = false;
    window.api.ptyDetach(terminalId);
  };

  const attach = async (since: PtyMark | null, screen: string | null) => {
    detach();
    const current = generation;
    const early: Array<[string, PtyMark]> = [];
    let replayed = false;
    stopListening = window.api.onPtyData(terminalId, (data, mark) => {
      if (replayed) show(data, mark);
      else early.push([data, mark]);
    });
    attached = true;
    const replay = await window.api.ptyAttach(terminalId, since).catch(() => null);
    if (current !== generation) return;
    const target = surfaceRef.current;
    if (replay?.reset) {
      target?.reset();
      target?.write(replay.data);
      seen = markOf(replay);
    } else {
      if (screen) target?.write(screen);
      if (replay) {
        target?.write(replay.data);
        seen = markOf(replay);
      } else if (screen) {
        seen = since;
      }
    }
    replayed = true;
    for (const [data, mark] of early) show(data, mark);
  };

  return {
    async open(windowVisible) {
      opened = true;
      const cached = takeTerminalSnapshot(terminalId);
      if (windowVisible) {
        await attach(cached?.mark ?? null, cached?.screen ?? null);
      } else if (cached) {
        surfaceRef.current?.write(cached.screen);
        seen = cached.mark;
      }
    },
    setWindowVisible(visible) {
      if (!opened) return;
      if (!visible) detach();
      else if (!attached) void attach(seen, null);
    },
    close() {
      const screen = surfaceRef.current?.serialize();
      const mark = seen;
      opened = false;
      detach();
      seen = null;
      if (screen && mark) keepTerminalSnapshot(terminalId, screen, mark);
    },
  };
}
