import { create } from "zustand";
import { installSocketApi } from "./bridge";

export type Boot =
  | { kind: "checking" }
  | { kind: "pair"; host: string | null; tailnet: boolean }
  | { kind: "app"; previewOrigin: string | null }
  | { kind: "unreachable" };

async function whoAmI(): Promise<Boot> {
  try {
    const response = await fetch("/api/me", { cache: "no-store", credentials: "same-origin" });
    const body = (await response.json().catch(() => ({}))) as {
      host?: string | null;
      tailnet?: boolean;
      previewOrigin?: string | null;
    };
    if (response.status === 401) {
      return { kind: "pair", host: body.host ?? null, tailnet: body.tailnet === true };
    }
    return response.ok
      ? { kind: "app", previewOrigin: body.previewOrigin ?? null }
      : { kind: "unreachable" };
  } catch {
    return { kind: "unreachable" };
  }
}

interface BootStore {
  boot: Boot;
  checking: boolean;
  check: () => Promise<void>;
}

export const useBootStore = create<BootStore>((set, get) => ({
  boot: { kind: "checking" },
  checking: false,
  check: async () => {
    if (get().checking) return;
    set({ checking: true });
    const boot = await whoAmI();
    if (boot.kind === "app") installSocketApi(() => void get().check());
    set({ boot, checking: false });
  },
}));

export const usePreviewOrigin = () =>
  useBootStore((s) => (s.boot.kind === "app" ? s.boot.previewOrigin : null));
