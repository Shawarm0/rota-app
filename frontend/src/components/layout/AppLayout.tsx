import { useEffect } from "react";
import { Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { BottomNav } from "./BottomNav";
import { PushPrompt } from "./PushPrompt";
import { useAuthStore } from "../../stores/authStore";
import { syncPushSubscription } from "../../lib/push";
import { getMe } from "../../api/auth.api";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { usePermissions } from "../../hooks/usePermissions";
import { PersonPanel } from "../people/PersonPanel";
import { CommandPalette } from "../search/CommandPalette";
import { useTheme } from "../../lib/theme";
import { useOverlays } from "../../lib/overlays";
import { AdditionalShiftModal } from "../shifts/AdditionalShiftModal";
import { useStoreView } from "../../hooks/useStoreView";
import { useNewVersion } from "../../hooks/useNewVersion";

export function AppLayout() {
  const userId = useAuthStore((s) => s.user?.id);
  const setUser = useAuthStore((s) => s.setUser);
  const role = useAuthStore((s) => s.user?.role);
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const { canManageStaff } = usePermissions();
  // Screens with colours worked out in code redraw when the theme changes
  const themeVersion = useTheme((s) => s.version);
  const addShift = useOverlays((s) => s.addShift);
  const closeAddShift = useOverlays((s) => s.closeAddShift);
  useNewVersion();

  // ?store=<id, name or "all"> (e.g. a store opened in a new tab) sets this tab's store
  const { stores, setStore, store, pin } = useStoreView();
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const wanted = params.get("store");
    if (!stores.length) return;
    if (wanted === null) {
      pin();
      return;
    }
    if (wanted === "all") setStore(null);
    else {
      const match = stores.find((s) => s.id === wanted || s.name === wanted);
      if (match) setStore(match.id);
    }
    const next = new URLSearchParams(params);
    next.delete("store");
    setParams(next, { replace: true });
  }, [params, stores, setStore, setParams, pin]);

  // Tabs say which store they show, so side-by-side tabs are easy to tell apart
  useEffect(() => {
    document.title = store ? `${store.name} · Rota` : "Rota";
  }, [store]);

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
        <Outlet key={themeVersion} />
      </main>
      {!isDesktop && <BottomNav />}
      {!isSystemAdmin && <CommandPalette />}
      {canManageStaff && <PersonPanel />}
      {canManageStaff && (
        <AdditionalShiftModal open={!!addShift} onClose={closeAddShift} defaultDate={addShift?.date} defaultUserId={addShift?.userId} preset={addShift ?? undefined} />
      )}
    </div>
  );
}
