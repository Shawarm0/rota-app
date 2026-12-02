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
  const chosen = useStoreViewState((s) => s.byUser[userId]);
  const choose = useStoreViewState((s) => s.choose);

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

  return { storeId, store, stores, multi, setStore, setStoreByName, isAll: multi && !storeId, label };
}
