import { useCallback, useMemo } from "react";
import { useAuthStore } from "../stores/authStore";
import { LOCK_TTL, useStoreViewState } from "../lib/storeView";
import { useLocations } from "./useLocations";
import { usePermissions } from "./usePermissions";

// The store a screen shows. Pass the screen's name to use its own store button (which only changes
// that screen); leave it out for the sidebar's store, which every screen starts from.
export function useStoreView(screen?: string) {
  const userId = useAuthStore((s) => s.user?.id ?? "");
  const { canManageStaff, homeStore } = usePermissions();
  const { data: locations } = useLocations();
  const state = useStoreViewState();

  const stores = useMemo(() => locations ?? [], [locations]);
  const multi = canManageStaff && stores.length > 1;
  const known = (id: string | null | undefined) => !!id && stores.some((s) => s.id === id);

  // Stores other tabs are locked to (theirs while they're open)
  const lockedElsewhere = useMemo(() => {
    const now = Date.now();
    return new Set(
      Object.entries(state.locks)
        .filter(([, l]) => l.userId === userId && l.tabId !== state.tabId && now - l.at < LOCK_TTL)
        .map(([id]) => id),
    );
  }, [state.locks, state.tabId, userId]);

  const locked = state.locked && state.locked.userId === userId && known(state.locked.storeId) ? state.locked.storeId : null;
  const chosen = userId in state.tab ? state.tab[userId] : state.last[userId];
  const fallback = homeStore && known(homeStore.id) && !lockedElsewhere.has(homeStore.id) ? homeStore.id : null;
  const globalId = !multi
    ? null
    : locked
      ? locked
      : chosen === null
        ? null
        : known(chosen) && !lockedElsewhere.has(chosen!)
          ? chosen!
          : fallback;

  const localChoice = screen ? state.local[screen] : undefined;
  const storeId = !multi ? null : screen && localChoice !== undefined && (localChoice === null || known(localChoice)) ? localChoice : globalId;
  const store = storeId ? (stores.find((s) => s.id === storeId) ?? null) : null;
  const globalStore = globalId ? (stores.find((s) => s.id === globalId) ?? null) : null;

  const { chooseGlobal, chooseLocal, pin: pinState } = state;
  // On a screen: just that screen. In the sidebar: this tab's store for every screen.
  const setStore = useCallback(
    (id: string | null) => {
      if (screen) chooseLocal(screen, id);
      else if (userId) chooseGlobal(userId, id);
    },
    [screen, userId, chooseLocal, chooseGlobal],
  );
  const setGlobalStore = useCallback((id: string | null) => userId && chooseGlobal(userId, id), [userId, chooseGlobal]);
  const setLocalStore = useCallback((target: string, id: string | null) => chooseLocal(target, id), [chooseLocal]);
  const pin = useCallback(() => {
    if (userId && multi) pinState(userId, globalId);
  }, [userId, multi, globalId, pinState]);

  // Open the same screen in a new tab locked to a store; this tab goes back to all stores
  const popOut = useCallback(
    (id: string) => {
      const url = new URL(window.location.href);
      url.searchParams.set("popout", id);
      window.open(url.toString(), "_blank", "noopener");
      if (userId) chooseGlobal(userId, null);
    },
    [userId, chooseGlobal],
  );

  // What to call the current view: the store, "All stores", or their one store
  const label = store?.name ?? (multi ? "All stores" : (homeStore?.name ?? "All stores"));

  return {
    storeId,
    store,
    stores,
    multi,
    label,
    isAll: multi && !storeId,
    // Changed by this screen's button, so not the same as the sidebar's
    isLocal: !!screen && localChoice !== undefined && storeId !== globalId,
    globalId,
    globalStore,
    locked,
    lockedElsewhere,
    setStore,
    setGlobalStore,
    setLocalStore,
    pin,
    popOut,
  };
}
