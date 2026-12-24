import { useMemo } from "react";
import { STAFF_ROLES, type User } from "../types";
import { useFeatures } from "./useFeatures";
import { useLocations } from "./useLocations";
import { usePermissions } from "./usePermissions";
import { useRoles } from "./useRoles";
import { useStoreView } from "./useStoreView";
import { useUsers } from "./useUsers";

// What the Roles screens show: the roles, the people at the store in view, and the store whose daily
// numbers are being set (none while looking at every store)
export function useRoleBoard() {
  const { isManager, isOwner, sharedStaff, canEditStoreId } = usePermissions();
  const { has } = useFeatures();
  const { data: roles, isLoading: rolesLoading } = useRoles(isManager);
  const { data: users, isLoading: usersLoading } = useUsers(STAFF_ROLES, isManager);
  const { data: locations } = useLocations();
  const { storeId, inScope, multi } = useStoreView("roles");

  // Shared staff: employees belong to every site
  const everywhere = (u: User) => sharedStaff && u.role === "EMPLOYEE" && !u.isAssistantManager;
  const people = useMemo(
    () =>
      (users ?? []).filter(
        (u) =>
          u.active !== false &&
          (everywhere(u) || (storeId ? u.locationId === storeId || !!u.workStores?.some((w) => w.locationId === storeId) : inScope(u.locationId))),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [users, storeId, inScope, sharedStaff],
  );
  const store = locations?.find((l) => l.id === (multi ? storeId : locations[0]?.id)) ?? null;

  return {
    allowed: isManager && has("ROLES"),
    loading: rolesLoading || usersLoading,
    roles: roles ?? [],
    people,
    store,
    canSetNumbers: !!store && canEditStoreId(store.id),
    // As the server has it: anyone based at, or also working at, a store they run
    canMove: (u: User) => isOwner || everywhere(u) || canEditStoreId(u.locationId) || !!u.workStores?.some((w) => canEditStoreId(w.locationId)),
  };
}
