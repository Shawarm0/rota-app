import { Link, NavLink } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { ChevronRight, LifeBuoy, LogOut, Menu, X } from "lucide-react";
import { openSupport } from "../../lib/support";
import clsx from "clsx";
import { useLogout } from "../../hooks/useAuth";
import { useNavCounts } from "../../hooks/useNavCounts";
import { roleLabel, type NavItem } from "../../lib/navigation";
import { usePhoneNav } from "../../hooks/usePhoneNav";
import { confirmAction } from "../../lib/confirm";
import { TAB_STATE } from "../../phone/nav";
import { useSheet } from "../../phone/sheet";
import { Avatar } from "../ui/Avatar";

function TabBadge({ item, counts }: { item: NavItem; counts: ReturnType<typeof useNavCounts> }) {
  if (!item.badge) return null;
  const count = counts[item.badge];
  if (!count) return null;
  return (
    <span
      className={clsx(
        "tnum absolute -top-1 left-[calc(50%+6px)] min-w-4 rounded-full px-1 text-[10px] font-bold leading-4 ring-2 ring-white",
        item.badge === "requests" || item.badge === "cover" ? "bg-warn-line text-ink" : "bg-iris text-white",
      )}
    >
      {count}
    </span>
  );
}

// Phone navigation: four tabs for the screens people use most, and a More sheet for the rest
export function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const logoutMutation = useLogout();
  const { user, isAssistantManager, counts, pathname, tabs, more, activeTab, moreActive, support } = usePhoneNav();
  const bar = useRef<HTMLElement>(null);
  const moreOverlay = useRef<HTMLDivElement>(null);
  const moreSheet = useRef<HTMLDivElement>(null);
  useSheet({ open: moreOpen, overlay: moreOverlay, sheet: moreSheet, onClose: () => setMoreOpen(false) });

  useEffect(() => setMoreOpen(false), [pathname]);

  // Bars that sit just above this one (a page's main action) need its height
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const html = document.documentElement;
    const measure = new ResizeObserver(() => html.style.setProperty("--phone-tabbar", `${el.offsetHeight}px`));
    measure.observe(el);
    return () => {
      measure.disconnect();
      html.style.removeProperty("--phone-tabbar");
    };
  }, []);

  const logOut = async () => {
    const ok = await confirmAction({ title: "Log out of Rota?", body: "You'll need your email and password to sign in again.", confirmLabel: "Log out", tone: "default" });
    if (ok) logoutMutation.mutate();
  };

  return (
    <>
      {moreOpen && (
        <div ref={moreOverlay} className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)}>
          <div data-backdrop className="pointer-events-none absolute inset-0 bg-ink/40 animate-backdrop-in" aria-hidden="true" />
          <div
            ref={moreSheet}
            role="dialog"
            aria-label="More"
            className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-sheet bg-canvas px-4 pt-2 pb-[calc(var(--phone-tabbar,80px)+16px)] shadow-pop overscroll-contain animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" aria-hidden="true" />
            {user && (
              <NavLink to="/settings" className="mb-5 flex items-center gap-3 rounded-card bg-white px-4 py-3 active:bg-line-soft">
                <Avatar userId={user.id} firstName={user.firstName} lastName={user.lastName} size="lg" self className="!h-12 !w-12 text-base" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-semibold">
                    {user.firstName} {user.lastName}
                  </span>
                  <span className="block text-[13px] text-fg-3">{roleLabel(user.role, isAssistantManager)}</span>
                </span>
                <ChevronRight className="h-[18px] w-[18px] text-fg-3/70" strokeWidth={2.2} />
              </NavLink>
            )}
            <div className="mb-5 divide-y divide-line-soft overflow-hidden rounded-card bg-white">
              {more.map((item) => {
                const Icon = item.icon;
                const count = item.badge ? counts[item.badge] : 0;
                return (
                  <NavLink
                    key={item.to + item.label}
                    to={item.to}
                    className={({ isActive }) => clsx("flex min-h-[50px] items-center gap-3 px-4 py-2.5 active:bg-line-soft", isActive && "bg-iris-soft/50")}
                  >
                    <Icon className="h-[22px] w-[22px] flex-shrink-0 text-iris" strokeWidth={1.9} />
                    <span className="flex-1 text-[16px] text-fg">{item.label}</span>
                    {count > 0 && <span className="tnum rounded-full bg-warn-soft px-2 text-[13px] font-semibold leading-6 text-warn-ink">{count}</span>}
                    <ChevronRight className="h-[18px] w-[18px] text-fg-3/70" strokeWidth={2.2} />
                  </NavLink>
                );
              })}
            </div>
            <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">
              {support?.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    openSupport();
                  }}
                  className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-line-soft"
                >
                  <LifeBuoy className="h-[22px] w-[22px] text-iris" strokeWidth={1.9} />
                  <span className="flex-1 text-[16px]">Report a problem</span>
                </button>
              )}
              <button type="button" onClick={logOut} className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-line-soft">
                <LogOut className="h-[22px] w-[22px] text-bad" strokeWidth={1.9} />
                <span className="flex-1 text-[16px] text-bad">Log out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <nav
        ref={bar}
        aria-label="Main"
        className="stays-put-tabs safe-area-pb fixed inset-x-0 bottom-0 z-50 grid border-t border-line bg-white/95 px-2 pt-2 backdrop-blur"
        style={{ gridTemplateColumns: `repeat(${tabs.length + (more.length ? 1 : 0)}, minmax(0, 1fr))` }}
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const on = activeTab === item.to && !moreOpen;
          return (
            <Link
              key={item.to}
              to={item.to}
              state={TAB_STATE}
              aria-current={on ? "page" : undefined}
              onClick={(e) => {
                setMoreOpen(false);
                // The tab already showing: back to its top, as an app's tabs do
                if (pathname !== item.to) return;
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={clsx(
                "relative flex flex-col items-center gap-[3px] py-0.5 text-[11px] font-medium transition-colors",
                on ? "text-iris" : "text-fg-3",
              )}
            >
              <span className={clsx("tab-icon relative", on && "tab-icon-on")}>
                <Icon className="h-[22px] w-[22px]" strokeWidth={1.9} />
              </span>
              {item.label}
              <TabBadge item={item} counts={counts} />
            </Link>
          );
        })}
        {more.length > 0 && (
          <button
            onClick={() => setMoreOpen(!moreOpen)}
            aria-expanded={moreOpen}
            className={clsx(
              "relative flex flex-col items-center gap-[3px] py-0.5 text-[11px] font-medium",
              moreOpen || moreActive ? "text-iris" : "text-fg-3",
            )}
          >
            <span className={clsx("tab-icon", (moreOpen || moreActive) && "tab-icon-on")}>
              {moreOpen ? <X className="h-[22px] w-[22px]" strokeWidth={1.9} /> : <Menu className="h-[22px] w-[22px]" strokeWidth={1.9} />}
            </span>
            More
            {counts.notifications > 0 && !moreOpen && (
              <span className="absolute -top-0.5 left-[calc(50%+6px)] h-2 w-2 rounded-full bg-[#f04438] ring-2 ring-white" />
            )}
          </button>
        )}
      </nav>
    </>
  );
}
