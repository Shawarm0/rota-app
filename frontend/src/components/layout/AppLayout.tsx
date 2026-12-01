import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { BottomNav } from "./BottomNav";
import { PushPrompt } from "./PushPrompt";
import { useAuthStore } from "../../stores/authStore";
import { syncPushSubscription } from "../../lib/push";
import { getMe } from "../../api/auth.api";
import { useIsDesktop } from "../../hooks/useMediaQuery";

export function AppLayout() {
  const userId = useAuthStore((s) => s.user?.id);
  const setUser = useAuthStore((s) => s.setUser);
  const role = useAuthStore((s) => s.user?.role);
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (!userId) return;
    syncPushSubscription().catch(() => {});
    // Pick up role changes (e.g. promoted to assistant manager) without signing out
    getMe()
      .then((me) => setUser({ ...useAuthStore.getState().user!, ...me }))
      .catch(() => {});
  }, [userId, setUser]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  // The system admin only uses the admin screen and settings; nobody else can open the admin screen
  const isSystemAdmin = role === "SYSTEM_ADMIN";
  if (isSystemAdmin && pathname !== "/admin" && pathname !== "/settings") return <Navigate to="/admin" replace />;
  if (!isSystemAdmin && pathname === "/admin") return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen bg-canvas md:flex">
      {isDesktop && <Sidebar />}
      {/* On phones the page scrolls behind the tab bar, so leave room for it at the bottom */}
      <main className="min-w-0 flex-1 pb-[calc(env(safe-area-inset-bottom)+92px)] md:pb-0">
        {!isSystemAdmin && <PushPrompt />}
        <Outlet />
      </main>
      {!isDesktop && <BottomNav />}
    </div>
  );
}
