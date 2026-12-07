import { create } from "zustand";
import type { PermissionAnswer, PermissionRequest } from "@native/agents/permissions";

interface PermissionStore {
  requests: PermissionRequest[];
  answering: string[];
  start: () => Promise<void>;
  answer: (id: string, answer: PermissionAnswer) => Promise<void>;
}

let stop: (() => void) | null = null;

export const usePermissionStore = create<PermissionStore>((set, get) => ({
  requests: [],
  answering: [],

  start: async () => {
    stop?.();
    let arrived: PermissionRequest[] | null = [];
    const offRequest = window.api.onPermissionRequest((request) => {
      arrived?.push(request);
      set((state) => ({ requests: [...state.requests, request] }));
    });
    const offResolved = window.api.onPermissionResolved((id) =>
      set((state) => ({
        requests: state.requests.filter((request) => request.id !== id),
        answering: state.answering.filter((item) => item !== id),
      })),
    );
    stop = () => {
      offRequest();
      offResolved();
    };
    const pending = await window.api.getPendingPermissions();
    const during = arrived;
    arrived = null;
    set((state) => {
      const requests = [
        ...pending,
        ...during.filter(
          (request) =>
            !pending.some((item) => item.id === request.id) &&
            state.requests.some((item) => item.id === request.id),
        ),
      ];
      return {
        requests,
        answering: state.answering.filter((id) => requests.some((request) => request.id === id)),
      };
    });
  },

  answer: async (id, answer) => {
    if (get().answering.includes(id)) return;
    set((state) => ({ answering: [...state.answering, id] }));
    await window.api.answerPermission(id, answer);
  },
}));
