import { useAuthStore } from "../stores/authStore";
import { usePermissions } from "./usePermissions";
import { useDashboard, useShiftsToCover } from "./useDashboard";
import { useCrossStoreRequests } from "./useShifts";
import { useUnreadCount } from "./useNotifications";
import { useStoreView } from "./useStoreView";
import { useHolidayRequests } from "./useHolidays";
import { useUsers } from "./useUsers";
import { groupHolidays } from "../lib/holidayGroups";
import { STAFF_ROLES } from "../types";

// Counts shown beside navigation items. Each query is only made for people who can see that list.
export function useNavCounts() {
  const permissions = usePermissions();
  const isSystemAdmin = useAuthStore((s) => s.user?.role) === "SYSTEM_ADMIN";
  // The system admin belongs to no business, so has no requests or shifts to count
  const isManager = permissions.isManager && !isSystemAdmin;
  const canManageStaff = permissions.canManageStaff && !isSystemAdmin;
  // Counted for the stores this tab shows: the sidebar's store, or all but those open in other tabs
  const { storeParam, inScope, inScopeName } = useStoreView();
  const { data: dashboard } = useDashboard(isManager, storeParam);
  const { data: crossStore } = useCrossStoreRequests(isManager);
  const { data: toCover } = useShiftsToCover(canManageStaff && !isManager);
  const { data: pending } = useHolidayRequests("PENDING", isManager);
  const { data: staff } = useUsers(STAFF_ROLES, isManager);
  const { data: unread } = useUnreadCount(!isSystemAdmin);

  const cover = isManager ? (dashboard?.shiftsNeedingCover ?? 0) : (toCover ?? []).filter((s) => inScopeName(s.location ?? s.rota.location?.name)).length;
  // Requests, as Requests and Holidays list them: three days asked for together is one, not three
  const homeOf = new Map((staff ?? []).map((u) => [u.id, u.locationId]));
  const holidays = isManager ? groupHolidays((pending ?? []).filter((h) => h.canDecide !== false && inScope(homeOf.get(h.userId)))).length : 0;
  const otherStores = (crossStore ?? []).filter((r) => inScope(r.user.locationId)).length;

  return {
    cover,
    holidays,
    requests: isManager ? cover + holidays + otherStores : 0,
    notifications: unread ?? 0,
  };
}
