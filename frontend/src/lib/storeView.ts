import { create } from "zustand";

/*
 * Which store the screens show.
 * - Global: the switcher in the sidebar. Each browser tab has its own, kept through refreshes; the
 *   latest choice is where new tabs start.
 * - Local: the store button on a screen. It only changes that screen, and goes back to the global
 *   store when the global one changes.
 * - Locked: a tab opened for one store ("open in a new tab") is locked to it, and that store leaves
 *   the other tabs' sidebar menus until the tab is closed.
 * Store ids; null = all stores; undefined = not chosen.
 */
const LAST_KEY = "storeView";
const TAB_KEY = "storeView.tab";
const LOCAL_KEY = "storeView.local";
const LOCKED_KEY = "storeView.locked";
const TAB_ID_KEY = "storeView.tabId";
export const LOCKS_KEY = "storeLocks";
// A lock counts while its tab keeps saying it's open
export const LOCK_TTL = 25_000;

type Choices = Record<string, string | null>;
export interface StoreLock {
  tabId: string;
  userId: string;
  at: number;
}

function read<T>(storage: () => Storage, key: string, fallback: T): T {
  try {
    const raw = storage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(storage: () => Storage, key: string, value: unknown) {
  try {
    if (value === null || value === undefined) storage().removeItem(key);
    else storage().setItem(key, JSON.stringify(value));
  } catch {
    // Not kept after a reload; still applies now
  }
}

function tabId(): string {
  const existing = read<string | null>(() => sessionStorage, TAB_ID_KEY, null);
  if (existing) return existing;
  const id = Math.random().toString(36).slice(2, 10);
  write(() => sessionStorage, TAB_ID_KEY, id);
  return id;
}

export function readLocks(): Record<string, StoreLock> {
  return read<Record<string, StoreLock>>(() => localStorage, LOCKS_KEY, {});
}

interface StoreViewState {
  tabId: string;
  tab: Choices;
  last: Choices;
  local: Choices;
  // This tab's lock: { userId, storeId }
  locked: { userId: string; storeId: string } | null;
  // Every tab's locks, by store id
  locks: Record<string, StoreLock>;
  chooseGlobal: (userId: string, storeId: string | null) => void;
  chooseLocal: (screen: string, storeId: string | null) => void;
  pin: (userId: string, storeId: string | null) => void;
  lockTab: (userId: string, storeId: string) => void;
  refreshLocks: () => void;
  heartbeat: () => void;
  release: () => void;
}

export const useStoreViewState = create<StoreViewState>((set, get) => ({
  tabId: tabId(),
  tab: read(() => sessionStorage, TAB_KEY, {}),
  last: read(() => localStorage, LAST_KEY, {}),
  local: read(() => sessionStorage, LOCAL_KEY, {}),
  locked: read(() => sessionStorage, LOCKED_KEY, null),
  locks: readLocks(),

  // The sidebar: this tab's store for every screen; screens go back to following it
  chooseGlobal: (userId, storeId) => {
    if (get().locked) return;
    const tab = { ...get().tab, [userId]: storeId };
    const last = { ...get().last, [userId]: storeId };
    write(() => sessionStorage, TAB_KEY, tab);
    write(() => localStorage, LAST_KEY, last);
    write(() => sessionStorage, LOCAL_KEY, {});
    set({ tab, last, local: {} });
  },
  chooseLocal: (screen, storeId) => {
    // A tab opened for one store shows only that store on every screen
    if (get().locked) return;
    const local = { ...get().local, [screen]: storeId };
    write(() => sessionStorage, LOCAL_KEY, local);
    set({ local });
  },
  // Keep the store a tab opened with, so a refresh doesn't pick up another tab's later choice
  pin: (userId, storeId) => {
    if (userId in get().tab) return;
    const tab = { ...get().tab, [userId]: storeId };
    write(() => sessionStorage, TAB_KEY, tab);
    set({ tab });
  },
  lockTab: (userId, storeId) => {
    // A fresh id: some browsers copy the opening tab's session into a new tab
    const id = Math.random().toString(36).slice(2, 10);
    write(() => sessionStorage, TAB_ID_KEY, id);
    set({ tabId: id });
    const locked = { userId, storeId };
    const tab = { ...get().tab, [userId]: storeId };
    write(() => sessionStorage, LOCKED_KEY, locked);
    write(() => sessionStorage, TAB_KEY, tab);
    write(() => sessionStorage, LOCAL_KEY, {});
    set({ locked, tab, local: {} });
    get().heartbeat();
  },
  refreshLocks: () => set({ locks: readLocks() }),
  // A locked tab says it's still open
  heartbeat: () => {
    const { locked, tabId: id } = get();
    if (!locked) return;
    const locks = { ...readLocks(), [locked.storeId]: { tabId: id, userId: locked.userId, at: Date.now() } };
    write(() => localStorage, LOCKS_KEY, locks);
    set({ locks });
  },
  // The tab is closing: free its store for the other tabs
  release: () => {
    const { locked, tabId: id } = get();
    if (!locked) return;
    const locks = readLocks();
    if (locks[locked.storeId]?.tabId === id) {
      delete locks[locked.storeId];
      write(() => localStorage, LOCKS_KEY, locks);
    }
  },
}));
