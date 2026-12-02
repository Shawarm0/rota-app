import { create } from "zustand";

// The store every screen shows, chosen in the sidebar (or the store button on a screen).
// Kept per person in this browser: undefined = not chosen yet, null = all stores, otherwise a store id.
const KEY = "storeView";

function read(): Record<string, string | null> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

interface StoreViewState {
  byUser: Record<string, string | null>;
  choose: (userId: string, storeId: string | null) => void;
}

export const useStoreViewState = create<StoreViewState>((set, get) => ({
  byUser: read(),
  choose: (userId, storeId) => {
    const byUser = { ...get().byUser, [userId]: storeId };
    try {
      localStorage.setItem(KEY, JSON.stringify(byUser));
    } catch {
      // Not remembered after a reload; still applies now
    }
    set({ byUser });
  },
}));
