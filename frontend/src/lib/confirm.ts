import { create } from "zustand";
import type { ReactNode } from "react";
import { askApp, inIosApp } from "./appBridge";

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
// In the iPhone app it's the phone's own alert; an app too old to show one gets the web's.
export async function confirmAction(o: ConfirmOptions) {
  const inPage = () => useConfirmStore.getState().ask(o);
  if (!inIosApp() || (o.body && typeof o.body !== "string")) return inPage();
  const { title, body, confirmLabel = "Confirm", cancelLabel = "Cancel", tone = "danger" } = o;
  return askApp<boolean>("confirm", { title, body: body || undefined, confirmLabel, cancelLabel, danger: tone === "danger" }).catch(inPage);
}
