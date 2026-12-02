import { useAuthStore } from "../stores/authStore";
import { usePermissions } from "./usePermissions";
import { useDashboard, useShiftsToCover } from "./useDashboard";
import { useCrossStoreRequests } from "./useShifts";
import { useUnreadCount } from "./useNotifications";
import { useStoreView } from "./useStoreView";

// Counts shown beside navigation items. Each query is only made for people who can see that list.
export function useNavCounts() {
  const { isManager, canManageStaff } = usePermissions();
  const isSystemAdmin = useAuthStore((s) => s.user?.role) === "SYSTEM_ADMIN";
  // Counted for the stores this tab shows: the sidebar's store, or all but those open in other tabs
  const { storeParam, inScope, inScopeName } = useStoreView();
  const { data: dashboard } = useDashboard(isManager, storeParam);
  const { data: crossStore } = useCrossStoreRequests(isManager);
  const { data: toCover } = useShiftsToCover(canManageStaff && !isManager);
  const { data: unread } = useUnreadCount(!isSystemAdmin);

  const cover = isManager ? (dashboard?.shiftsNeedingCover ?? 0) : (toCover ?? []).filter((s) => inScopeName(s.location ?? s.rota.location?.name)).length;
  const holidays = isManager ? (dashboard?.pendingHolidays ?? 0) : 0;
  const otherStores = (crossStore ?? []).filter((r) => inScope(r.user.locationId)).length;

  return {
    cover,
    holidays,
    requests: isManager ? cover + holidays + otherStores : 0,
    notifications: unread ?? 0,
  };
}
