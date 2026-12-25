import { useEffect, useLayoutEffect, useRef } from "react";
import { Navigate, Outlet, useLocation, useNavigationType, useSearchParams } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { BottomNav } from "./BottomNav";
import { AppTabBar } from "./AppTabBar";
import { PushPrompt } from "./PushPrompt";
import { useAuthStore } from "../../stores/authStore";
import { syncPushSubscription } from "../../lib/push";
import { askApp, inIosApp, linkIosApp, onIosAppNeedsLink } from "../../lib/iosApp";
import { getMe } from "../../api/auth.api";
import { adoptPlaceWords, placeWordsOf } from "../../lib/terms";
import { useSupportWidget } from "../../lib/support";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { usePermissions } from "../../hooks/usePermissions";
import { PersonPanel } from "../people/PersonPanel";
import { AdminSearch } from "../search/AdminSearch";
import { TopBanners } from "./TopBanners";
import { CommandPalette } from "../search/CommandPalette";
import { useTheme } from "../../lib/theme";
import { useOverlays } from "../../lib/overlays";
import { AdditionalShiftModal } from "../shifts/AdditionalShiftModal";
import { useStoreView } from "../../hooks/useStoreView";
import { LOCKS_KEY, useStoreViewState } from "../../lib/storeView";
import { useNewVersion } from "../../hooks/useNewVersion";
import { signedInAs } from "../../lib/signInAs";
import { SignedInAsBanner } from "./SignedInAsBanner";
import { consumeSimpleMove } from "../../phone/nav";
import { OfflineNote } from "../../phone/OfflineNote";
import { PullToRefresh } from "../../phone/PullToRefresh";

// Where each page was scrolled to, so going back on a phone returns to the same place. Kept here so it
// outlasts a visit to a page outside this layout, such as Help.
const scrolls = new Map<string, number>();

export function AppLayout() {
  const userId = useAuthStore((s) => s.user?.id);
  // "Report a problem", when a Tickets site is set up
  useSupportWidget();
  const setUser = useAuthStore((s) => s.setUser);
  const role = useAuthStore((s) => s.user?.role);
  const location = useLocation();
  const { pathname, search } = location;
  const navType = useNavigationType();
  const isDesktop = useIsDesktop();
  const { canManageStaff } = usePermissions();
  // Screens with colours worked out in code redraw when the theme changes
  const themeVersion = useTheme((s) => s.version);
  const addShift = useOverlays((s) => s.addShift);
  const closeAddShift = useOverlays((s) => s.closeAddShift);
  useNewVersion();

  // ?popout=<store id> (a store opened in a new tab) locks this tab to it;
  // ?store=<id, name or "all"> sets this tab's sidebar store
  const { stores, setGlobalStore, globalStore, locked, pin, lockedElsewhere, allLabel } = useStoreView();
  const { lockTab, heartbeat, release, refreshLocks } = useStoreViewState.getState();
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (!stores.length || !userId) return;
    const popout = params.get("popout");
    const wanted = params.get("store");
    if (popout === null && wanted === null) {
      pin();
      return;
    }
    if (popout && stores.some((s) => s.id === popout)) lockTab(userId, popout);
    else if (wanted === "all") setGlobalStore(null);
    else if (wanted) {
      const match = stores.find((s) => s.id === wanted || s.name === wanted);
      if (match) setGlobalStore(match.id);
    }
    const next = new URLSearchParams(params);
    next.delete("popout");
    next.delete("store");
    setParams(next, { replace: true });
  }, [params, stores, userId, setGlobalStore, setParams, pin, lockTab]);

  // A locked tab keeps telling the others it's open, and frees its store when it closes
  useEffect(() => {
    if (!locked) return;
    heartbeat();
    const timer = window.setInterval(heartbeat, 8000);
    window.addEventListener("pagehide", release);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", release);
    };
  }, [locked, heartbeat, release]);

  // Hear about other tabs locking or freeing a store, and drop locks from tabs that closed without saying
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === LOCKS_KEY && refreshLocks();
    window.addEventListener("storage", onStorage);
    const timer = window.setInterval(refreshLocks, 10_000);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.clearInterval(timer);
    };
  }, [refreshLocks]);

  // Tabs say which store they show, so side-by-side tabs are easy to tell apart
  useEffect(() => {
    document.title = globalStore ? `${globalStore.name} · Rota` : lockedElsewhere.size ? `${allLabel} · Rota` : "Rota";
  }, [globalStore, locked, lockedElsewhere.size, allLabel]);

  // In the iOS app: the phone's widget, reminders and notifications follow whoever is signed in
  useEffect(() => {
    if (!userId) return;
    const link = () => {
      const user = useAuthStore.getState().user;
      if (user) linkIosApp(user).catch(() => {});
    };
    link();
    return onIosAppNeedsLink(link);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    syncPushSubscription().catch(() => {});
    // Pick up role changes (e.g. promoted to assistant manager) without signing out
    getMe()
      .then((me) => {
        setUser({ ...useAuthStore.getState().user!, ...me });
        // The business's word for its places (store, site...); reloads once if it changed
        adoptPlaceWords(placeWordsOf(me.business));
        // Without clocking in on their plan, the iPhone app has nothing to remind them of
        if (inIosApp() && me.business?.features && !me.business.features.includes("TIMESHEETS")) askApp("setReminders", { on: false }).catch(() => {});
      })
      .catch(() => {});
  }, [userId, setUser]);

  useEffect(() => {
    const save = () => scrolls.set(location.key, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, [location.key]);

  // A new page starts at the top (a link to part of a page, /settings#rotas, scrolls there itself).
  // Going back on a phone returns to where the page was. PhoneRouter slides pages; where the browser can't
  // do that, the new page slides in by itself here.
  const page = useRef<HTMLDivElement>(null);
  const lastPath = useRef<string | null>(null);
  useLayoutEffect(() => {
    const slide = consumeSimpleMove();
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (!isDesktop && navType === "POP") window.scrollTo(0, scrolls.get(location.key) ?? 0);
    else if (!window.location.hash) window.scrollTo(0, 0);
    const el = page.current;
    if (isDesktop || !el) return;
    el.classList.remove("page-push", "page-pop");
    if (slide) {
      void el.offsetWidth;
      el.classList.add(slide === "push" ? "page-push" : "page-pop");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  // The system admin uses the admin screens and settings (and "Sign in as" for everything else);
  // nobody else can open the admin screens
  const isSystemAdmin = role === "SYSTEM_ADMIN";
  const onAdminScreen = pathname === "/admin" || pathname.startsWith("/admin/");
  // Links meant for managers (e.g. a password request's ?reset=) carry on to the admin overview
  if (isSystemAdmin && !onAdminScreen && pathname !== "/settings" && !pathname.startsWith("/settings/")) return <Navigate to={{ pathname: "/admin", search }} replace />;
  if (!isSystemAdmin && onAdminScreen) return <Navigate to="/" replace />;

  return (
    // The iPad app (the desktop layout) starts below the status bar, which shows over the page
    <div className="min-h-screen bg-canvas md:flex md:ios:pt-[env(safe-area-inset-top)]">
      {isDesktop && <Sidebar />}
      {/* On phones the page scrolls behind the tab bar, so leave room for it at the bottom (the iPhone app's own bar is --app-tabbar tall) */}
      <main className="min-w-0 flex-1 pb-[calc(env(safe-area-inset-bottom)+92px)] app-tabs:pb-[calc(var(--app-tabbar,83px)+40px)] md:pb-0">
        {/* The iPhone app asks for notifications itself when someone signs in */}
        {/* (on phones, only on Home, so it isn't on every page) */}
        {!isSystemAdmin && !signedInAs && !inIosApp() && isDesktop && <PushPrompt />}
        <TopBanners />
        <div ref={page}>
          <Outlet key={themeVersion} />
        </div>
      </main>
      {!isDesktop && (inIosApp() ? <AppTabBar /> : <BottomNav />)}
      {!isDesktop && <OfflineNote />}
      {!isDesktop && !inIosApp() && <PullToRefresh />}
      {signedInAs && <SignedInAsBanner />}
      {isSystemAdmin ? <AdminSearch /> : <CommandPalette />}
      {canManageStaff && <PersonPanel />}
      {canManageStaff && (
        <AdditionalShiftModal open={!!addShift} onClose={closeAddShift} defaultDate={addShift?.date} defaultUserId={addShift?.userId} preset={addShift ?? undefined} />
      )}
    </div>
  );
}
