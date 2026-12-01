import { create } from "zustand";
import type { ReactNode } from "react";

interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
}

interface ConfirmState {
  request: (ConfirmOptions & { resolve: (ok: boolean) => void }) | null;
  ask: (o: ConfirmOptions) => Promise<boolean>;
  settle: (ok: boolean) => void;
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  request: null,
  ask: (o) =>
    new Promise<boolean>((resolve) => {
      get().request?.resolve(false);
      set({ request: { ...o, resolve } });
    }),
  settle: (ok) => {
    get().request?.resolve(ok);
    set({ request: null });
  },
}));

// One look for "are you sure?" everywhere, instead of the browser's confirm box:
// if (await confirmAction({ title: "Delete store?", tone: "danger" })) ...
export function confirmAction(o: ConfirmOptions) {
  return useConfirmStore.getState().ask(o);
}
