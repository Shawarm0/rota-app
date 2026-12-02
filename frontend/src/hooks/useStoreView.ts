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

  // A screen's own choice counts unless that store has since been opened in another tab
  const localChoice = screen ? state.local[screen] : undefined;
  const localOk = localChoice !== undefined && (localChoice === null || (known(localChoice) && !lockedElsewhere.has(localChoice)));
  const storeId = !multi ? null : screen && localOk ? localChoice! : globalId;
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

  // The stores in view: one, or on "All stores" every store except those open in other tabs.
  // null when nothing needs filtering (one store's managers, or all stores with none in other tabs).
  const remaining = stores.filter((s) => !lockedElsewhere.has(s.id));
  const scope = !multi ? null : store ? [store] : lockedElsewhere.size ? remaining : null;
  const scopeIds = scope ? scope.map((s) => s.id) : null;
  const scopeNames = scope ? scope.map((s) => s.name) : null;
  // Items with no store (e.g. a shift with no store set) show in every view
  const inScope = useCallback((id: string | null | undefined) => !scopeIds || !id || scopeIds.includes(id), [scopeIds]);
  const inScopeName = useCallback((name: string | null | undefined) => !scopeNames || !name || scopeNames.includes(name), [scopeNames]);

  // "All stores" while some are in other tabs names what's left: "Ormskirk & Euxton", or "All but Skelmersdale"
  const allLabel = (() => {
    if (!lockedElsewhere.size) return "All stores";
    if (remaining.length <= 2) return remaining.map((s) => s.name).join(" & ") || "No stores";
    return `All but ${stores.filter((s) => lockedElsewhere.has(s.id)).map((s) => s.name).join(" & ")}`;
  })();
  // What to call the current view: the store, all stores, or their one store
  const label = store?.name ?? (multi ? allLabel : (homeStore?.name ?? "All stores"));

  return {
    storeId,
    store,
    stores,
    multi,
    label,
    isAll: multi && !storeId,
    allLabel,
    scopeIds,
    scopeNames,
    inScope,
    inScopeName,
    // Several stores in view (all but those open in other tabs)
    splitByStore: !!scope && scope.length > 1,
    // For the server's store filter (one id, several separated by commas, or undefined for all)
    storeParam: scopeIds ? scopeIds.join(",") || "none" : undefined,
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
