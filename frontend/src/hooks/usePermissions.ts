import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../stores/authStore";
import * as locationApi from "../api/location.api";
import { useTabStores } from "./useTabStores";

export function usePermissions() {
  const user = useAuthStore((s) => s.user);
  const isOwner = user?.role === "OWNER" || user?.role === "SYSTEM_ADMIN";
  const isStoreManager = user?.role === "MANAGER";
  const isAssistantManager = user?.role === "EMPLOYEE" && Boolean(user.isAssistantManager);
  const homeStore = user?.location ?? null;
  // Staff work across every site: employees belong to no site, and any manager looks after them
  const sharedStaff = !!user?.business?.sharedStaff;

  // Stores this person can change; null means every store. Comes from /auth/me, with a fallback
  // until that has loaded.
  const accountStores =
    user?.editableStores !== undefined
      ? user.editableStores
      : isOwner || (isAssistantManager && !homeStore)
        ? null
        : homeStore
          ? [homeStore]
          : [];

  // Then narrowed to what this tab may change: a tab opened for one store changes only that store,
  // and no other tab changes a store that's open in its own tab
  const { lockedHere, allowsId, restricted } = useTabStores();
  const { data: locations } = useQuery({ queryKey: ["locations"], queryFn: locationApi.listLocations, enabled: !!user && restricted });
  const idOfName = (name: string) => locations?.find((l) => l.name === name)?.id ?? accountStores?.find((s) => s.name === name)?.id;
  const tabAllowsName = (name: string | null | undefined) => {
    if (!restricted) return true;
    if (!name) return !lockedHere;
    const id = idOfName(name);
    return id ? allowsId(id) : !lockedHere;
  };
  const editableStores =
    accountStores === null
      ? restricted
        ? (locations ?? []).filter((l) => allowsId(l.id)).map((l) => ({ id: l.id, name: l.name }))
        : null
      : accountStores.filter((s) => allowsId(s.id));

  return {
    isOwner,
    isStoreManager,
    // Owner and store managers: manager dashboard and rota builder
    isManager: isOwner || isStoreManager,
    isAssistantManager,
    // Can see the whole team's shifts, manage staff, cover, reports and holiday approvals
    canManageStaff: isOwner || isStoreManager || isAssistantManager,
    editableStores,
    // Whether this tab is locked to one store (it changes nothing else)
    tabStoreId: lockedHere,
    canEditStore: (store: string | null | undefined) =>
      (accountStores === null || (!!store && accountStores.some((s) => s.name === store))) && tabAllowsName(store),
    canEditStoreId: (storeId: string | null | undefined) =>
      (accountStores === null || (!!storeId && accountStores.some((s) => s.id === storeId))) && allowsId(storeId),
    // Category names: the owner for every store, a store manager for their own store only
    canSeeCategoryNames: isOwner || isStoreManager,
    seesCategoryNamesFor: (storeId: string | null | undefined) =>
      isOwner || (isStoreManager && (sharedStaff || (!!storeId && storeId === homeStore?.id))),
    sharedStaff,
    homeStore,
    // A store-based assistant manager who also works elsewhere views one store's calendar at a time
    calendarStores: isAssistantManager && homeStore ? (user?.calendarStores ?? [homeStore]) : null,
    // Location dropdown options limited to the stores this person can change
    // (and this tab may change)
    storeOptions: (locations: { id: string; name: string }[] | undefined, by: "id" | "name" = "name") =>
      accountStores === null && !lockedHere
        ? [{ value: "", label: "No location" }, ...(locations?.filter((l) => allowsId(l.id)).map((l) => ({ value: l[by], label: l.name })) || [])]
        : accountStores === null
          ? (locations ?? []).filter((l) => allowsId(l.id)).map((l) => ({ value: l[by], label: l.name }))
          : accountStores.filter((s) => allowsId(s.id)).map((l) => ({ value: l[by], label: l.name })),
  };
}
