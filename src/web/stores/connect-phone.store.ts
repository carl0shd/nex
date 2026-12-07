import { create } from "zustand";

interface ConnectPhoneStore {
  open: boolean;
  show: () => void;
  hide: () => void;
}

export const useConnectPhoneStore = create<ConnectPhoneStore>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));
