import { create } from "zustand";

// The store the screens show, chosen in the sidebar (or the store button on a screen).
// Each browser tab keeps its own choice, so two stores can be open side by side; the latest
// choice is also remembered as the starting point for new tabs.
// Per person: undefined = not chosen yet, null = all stores, otherwise a store id.
const LAST_KEY = "storeView";
const TAB_KEY = "storeView.tab";

function read(storage: () => Storage, key: string): Record<string, string | null> {
  try {
    return JSON.parse(storage().getItem(key) || "{}");
  } catch {
    return {};
  }
}

function write(storage: () => Storage, key: string, value: Record<string, string | null>) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    // Not kept after a reload; still applies now
  }
}

interface StoreViewState {
  // This tab's choice
  tab: Record<string, string | null>;
  // The last choice in any tab, for tabs that haven't chosen
  last: Record<string, string | null>;
  choose: (userId: string, storeId: string | null) => void;
  // Keep the store a tab opened with, so a refresh doesn't pick up another tab's later choice
  pin: (userId: string, storeId: string | null) => void;
}

export const useStoreViewState = create<StoreViewState>((set, get) => ({
  tab: read(() => sessionStorage, TAB_KEY),
  last: read(() => localStorage, LAST_KEY),
  choose: (userId, storeId) => {
    const tab = { ...get().tab, [userId]: storeId };
    const last = { ...get().last, [userId]: storeId };
    write(() => sessionStorage, TAB_KEY, tab);
    write(() => localStorage, LAST_KEY, last);
    set({ tab, last });
  },
  pin: (userId, storeId) => {
    if (userId in get().tab) return;
    const tab = { ...get().tab, [userId]: storeId };
    write(() => sessionStorage, TAB_KEY, tab);
    set({ tab });
  },
}));
