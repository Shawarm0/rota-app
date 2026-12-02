import { useCallback, useMemo } from "react";
import { useAuthStore } from "../stores/authStore";
import { useStoreViewState } from "../lib/storeView";
import { useLocations } from "./useLocations";
import { usePermissions } from "./usePermissions";

// Which store the screens show. Managers who see more than one store start on their home store
// (or all stores if they have none) until they pick another in the sidebar.
export function useStoreView() {
  const userId = useAuthStore((s) => s.user?.id ?? "");
  const { canManageStaff, homeStore } = usePermissions();
  const { data: locations } = useLocations();
  const chosen = useStoreViewState((s) => (userId in s.tab ? s.tab[userId] : s.last[userId]));
  const choose = useStoreViewState((s) => s.choose);
  const pinState = useStoreViewState((s) => s.pin);

  const stores = useMemo(() => locations ?? [], [locations]);
  const multi = canManageStaff && stores.length > 1;
  const known = (id: string | null | undefined) => !!id && stores.some((s) => s.id === id);
  const fallback = homeStore && known(homeStore.id) ? homeStore.id : null;
  const storeId = !multi ? null : chosen === null ? null : known(chosen) ? chosen! : fallback;
  const store = storeId ? (stores.find((s) => s.id === storeId) ?? null) : null;

  const setStore = useCallback((id: string | null) => userId && choose(userId, id), [userId, choose]);
  const setStoreByName = useCallback(
    (name: string | null) => setStore(name ? (stores.find((s) => s.name === name)?.id ?? null) : null),
    [stores, setStore],
  );

  // What to call the current view: the store, "All stores", or their one store
  const label = store?.name ?? (multi ? "All stores" : (homeStore?.name ?? "All stores"));

  // The same screen in a new tab, showing another store (or "all"), so two can be worked on side by side
  const openInNewTab = useCallback((id: string | null) => {
    const url = new URL(window.location.href);
    url.searchParams.set("store", id ?? "all");
    window.open(url.toString(), "_blank", "noopener");
  }, []);

  // Called once the stores have loaded: this tab keeps what it's showing now
  const pin = useCallback(() => {
    if (userId && multi) pinState(userId, storeId);
  }, [userId, multi, storeId, pinState]);

  return { storeId, store, stores, multi, setStore, setStoreByName, isAll: multi && !storeId, label, openInNewTab, pin };
}
