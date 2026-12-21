import { NavLink, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { LogOut, Menu, X, LifeBuoy } from "lucide-react";
import { openSupport, useSupportConfig } from "../../lib/support";
import clsx from "clsx";
import { useAuthStore } from "../../stores/authStore";
import { useLogout } from "../../hooks/useAuth";
import { usePermissions } from "../../hooks/usePermissions";
import { useNavCounts } from "../../hooks/useNavCounts";
import { mobileTabs, roleLabel, type NavItem } from "../../lib/navigation";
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
  const user = useAuthStore((s) => s.user);
  const { isManager, isAssistantManager } = usePermissions();
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const counts = useNavCounts();
  const logoutMutation = useLogout();
  const { pathname } = useLocation();
  const { tabs, more: allMore } = mobileTabs({ isOwner: user?.role === "OWNER", isManager, isAssistantManager, isSystemAdmin });
  // Pages they've hidden from their sidebar are left out of More too (Settings always stays)
  const hidden = new Set(user?.navLayout?.hidden ?? []);
  const more = allMore.filter((i) => i.to === "/settings" || !hidden.has(i.to));
  const moreActive = more.some((i) => pathname.startsWith(i.to));
  const { data: support } = useSupportConfig();

  useEffect(() => setMoreOpen(false), [pathname]);

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-[2px]" onClick={() => setMoreOpen(false)}>
          <div
            role="dialog"
            aria-label="More"
            className="absolute inset-x-0 bottom-0 rounded-t-sheet bg-white px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)+88px)] shadow-pop animate-sheet-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" aria-hidden="true" />
            {user && (
              <div className="mb-3 flex items-center gap-3 rounded-card bg-canvas px-3 py-3">
                <Avatar userId={user.id} firstName={user.firstName} lastName={user.lastName} size="lg" self />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">
                    {user.firstName} {user.lastName}
                  </p>
                  <p className="text-[13px] text-fg-3">{roleLabel(user.role, isAssistantManager)}</p>
                </div>
                <button
                  onClick={() => logoutMutation.mutate()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line-strong bg-white px-3 text-[13px] font-medium"
                >
                  <LogOut className="h-4 w-4" />
                  Log out
                </button>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {more.map((item) => {
                const Icon = item.icon;
                const count = item.badge ? counts[item.badge] : 0;
                return (
                  <NavLink
                    key={item.to + item.label}
                    to={item.to}
                    className={({ isActive }) =>
                      clsx(
                        "relative flex flex-col items-center gap-1.5 rounded-card border px-2 py-3 text-center text-[13px] font-medium",
                        isActive ? "border-iris bg-iris-soft text-iris-ink" : "border-line text-fg",
                      )
                    }
                  >
                    <Icon className="h-5 w-5" strokeWidth={1.9} />
                    {item.label}
                    {count > 0 && (
                      <span className="tnum absolute right-2 top-2 min-w-[18px] rounded-full bg-warn-soft px-1 text-[11px] font-semibold leading-[18px] text-warn-ink">
                        {count}
                      </span>
                    )}
                  </NavLink>
                );
              })}
              {support?.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    openSupport();
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-card border border-line px-2 py-3 text-center text-[13px] font-medium text-fg"
                >
                  <LifeBuoy className="h-5 w-5" strokeWidth={1.9} />
                  Report a problem
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Main"
        className="safe-area-pb fixed inset-x-0 bottom-0 z-50 grid border-t border-line bg-white/95 px-2 pt-2 backdrop-blur"
        style={{ gridTemplateColumns: `repeat(${tabs.length + (more.length ? 1 : 0)}, minmax(0, 1fr))` }}
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                clsx(
                  "relative flex flex-col items-center gap-[3px] py-0.5 text-[11px] font-medium transition-colors",
                  isActive ? "text-iris" : "text-fg-3",
                )
              }
            >
              <span className="relative">
                <Icon className="h-[22px] w-[22px]" strokeWidth={1.9} />
              </span>
              {item.label}
              <TabBadge item={item} counts={counts} />
            </NavLink>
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
            {moreOpen ? <X className="h-[22px] w-[22px]" strokeWidth={1.9} /> : <Menu className="h-[22px] w-[22px]" strokeWidth={1.9} />}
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
