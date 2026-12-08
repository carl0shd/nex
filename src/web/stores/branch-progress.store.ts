import { create } from "zustand";
import type { BranchStep, SessionMove } from "@native/db/types";
import type { BranchMove } from "@/lib/conversation-inserts";

interface BranchProgressStore {
  steps: Record<string, BranchStep>;
  moved: Record<string, BranchMove>;
  load: () => Promise<void>;
}

let unsubscribe: (() => void) | null = null;

const movedBy = (moves: readonly SessionMove[]) =>
  Object.fromEntries(moves.map(({ sessionId, branch, base }) => [sessionId, { branch, base }]));

export const useBranchProgressStore = create<BranchProgressStore>((set) => ({
  steps: {},
  moved: {},
  load: async () => {
    unsubscribe?.();
    const offProgress = window.api.onBranchProgress(({ sessionId, step }) =>
      set((state) => {
        const { [sessionId]: _done, ...rest } = state.steps;
        return { steps: step ? { ...rest, [sessionId]: step } : rest };
      }),
    );
    const offMoved = window.api.onSessionMoved((move) =>
      set((state) => ({ moved: { ...state.moved, ...movedBy([move]) } })),
    );
    unsubscribe = () => {
      offProgress();
      offMoved();
    };
    const moves = await window.api.sessionMoves().catch(() => []);
    set((state) => ({ moved: { ...movedBy(moves), ...state.moved } }));
  },
}));
