import { create } from "zustand";

export const BROWSER_DRIVING_MS = 4_000;

export interface BrowserActivity {
  status: string;
  at: number;
  url?: string;
  point?: { x: number; y: number };
  pointAt?: number;
}

interface AgentBrowserStore {
  activity: Record<string, BrowserActivity>;
  openRequest: { sessionId: string; url: string; request: number } | null;
  report: (
    sessionId: string,
    status: string,
    url?: string,
    point?: { x: number; y: number },
  ) => void;
  dismiss: (sessionId: string) => void;
  requestOpen: (sessionId: string, url: string) => void;
}

export const useAgentBrowserStore = create<AgentBrowserStore>((set) => ({
  activity: {},
  openRequest: null,
  report: (sessionId, status, url, point) =>
    set((state) => {
      const previous = state.activity[sessionId];
      return {
        activity: {
          ...state.activity,
          [sessionId]: {
            status,
            at: Date.now(),
            url: url ?? previous?.url,
            point: point ?? previous?.point,
            pointAt: point ? Date.now() : previous?.pointAt,
          },
        },
      };
    }),
  dismiss: (sessionId) =>
    set((state) => {
      const { [sessionId]: _gone, ...rest } = state.activity;
      return { activity: rest };
    }),
  requestOpen: (sessionId, url) =>
    set((state) => ({
      openRequest: { sessionId, url, request: (state.openRequest?.request ?? 0) + 1 },
    })),
}));
