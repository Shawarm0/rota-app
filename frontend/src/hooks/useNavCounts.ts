import { useAuthStore } from "../stores/authStore";
import { usePermissions } from "./usePermissions";
import { useDashboard, useShiftsToCover } from "./useDashboard";
import { useCrossStoreRequests } from "./useShifts";
import { useUnreadCount } from "./useNotifications";

// Counts shown beside navigation items. Each query is only made for people who can see that list.
export function useNavCounts() {
  const { isManager, canManageStaff } = usePermissions();
  const isSystemAdmin = useAuthStore((s) => s.user?.role) === "SYSTEM_ADMIN";
  const { data: dashboard } = useDashboard(isManager);
  const { data: crossStore } = useCrossStoreRequests(isManager);
  const { data: toCover } = useShiftsToCover(canManageStaff && !isManager);
  const { data: unread } = useUnreadCount(!isSystemAdmin);

  const cover = isManager ? (dashboard?.shiftsNeedingCover ?? 0) : (toCover?.length ?? 0);
  const holidays = isManager ? (dashboard?.pendingHolidays ?? 0) : 0;

  return {
    cover,
    holidays,
    requests: isManager ? cover + holidays + (crossStore?.length ?? 0) : 0,
    notifications: unread ?? 0,
  };
}
