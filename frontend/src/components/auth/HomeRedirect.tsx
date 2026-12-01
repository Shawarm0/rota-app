import { Navigate } from "react-router-dom";
import { useAuthStore } from "../../stores/authStore";
import { usePermissions } from "../../hooks/usePermissions";

// Each person's start page: the system admin's admin screen, the manager home for owners and store
// managers, and "My week" for everyone else
export function HomeRedirect() {
  const role = useAuthStore((s) => s.user?.role);
  const { isManager } = usePermissions();
  if (role === "SYSTEM_ADMIN") return <Navigate to="/admin" replace />;
  return <Navigate to={isManager ? "/manager" : "/dashboard"} replace />;
}
