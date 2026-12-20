import { useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { Bell, LogOut, Search } from "lucide-react";
import clsx from "clsx";
import { useAuthStore } from "../../stores/authStore";
import { useLogout } from "../../hooks/useAuth";
import { usePermissions } from "../../hooks/usePermissions";
import { useNavCounts } from "../../hooks/useNavCounts";
import { sidebarGroups, sidebarFooter, roleLabel, type NavItem } from "../../lib/navigation";
import { Avatar } from "../ui/Avatar";
import { BrandMark } from "./BrandMark";
import { StorePicker } from "./StorePicker";
import { useStoreView } from "../../hooks/useStoreView";
import { NotificationsPopover } from "../notifications/NotificationsPopover";
import { useOverlays } from "../../lib/overlays";
import { term } from "../../lib/terms";

function NavBadge({ item, counts }: { item: NavItem; counts: ReturnType<typeof useNavCounts> }) {
  if (!item.badge) return null;
  const count = counts[item.badge];
  if (!count) return null;
  if (item.badge === "notifications") {
    return <span className="h-[7px] w-[7px] rounded-full bg-[#f97066]" aria-label={`${count} unread`} />;
  }
  const urgent = item.badge === "cover" || item.badge === "requests";
  return (
    <span
      className={clsx(
        "tnum rounded-full px-[7px] text-xs font-semibold leading-5",
        urgent ? "bg-warn-light/15 text-warn-light" : "bg-ink-3 text-line-strong",
      )}
    >
      {count}
    </span>
  );
}

function SidebarLink({ item, counts }: { item: NavItem; counts: ReturnType<typeof useNavCounts> }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        clsx(
          "flex h-[34px] items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors",
          isActive ? "bg-ink-2 text-white" : "text-sidebar-fg hover:bg-[#1a1d24] hover:text-white",
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={clsx("h-4 w-4", isActive && "text-iris-light")} strokeWidth={1.9} />
          <span className="flex-1 truncate">{item.label}</span>
          <NavBadge item={item} counts={counts} />
        </>
      )}
    </NavLink>
  );
}

// Desktop navigation: a dark column with the brand, grouped links, and the signed-in person at the bottom
export function Sidebar() {
  const user = useAuthStore((s) => s.user);
  const { isManager, isAssistantManager, homeStore } = usePermissions();
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const logoutMutation = useLogout();
  const counts = useNavCounts();
  const { multi: multiStore } = useStoreView();
  const groups = sidebarGroups({ isManager, isAssistantManager, isSystemAdmin });
  const footer = sidebarFooter.filter((i) => i.to !== "/notifications");
  const setSearchOpen = useOverlays((s) => s.setSearchOpen);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <aside className="sticky top-0 flex h-screen w-60 flex-shrink-0 flex-col bg-ink px-3 py-3.5 text-sidebar-fg">
      {/* Managers with several stores switch the store every screen shows here */}
      {multiStore && !isSystemAdmin ? (
        <div className="pb-3">
          <StorePicker variant="sidebar" />
        </div>
      ) : (
        <div className="flex items-center gap-2.5 px-1.5 pb-4 pt-1">
          <BrandMark className="h-[30px] w-[30px]" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white">Rota</div>
            <div className="truncate text-xs">{homeStore?.name ?? (isSystemAdmin ? "Administration" : `All ${term.stores}`)}</div>
          </div>
        </div>
      )}

      {!isSystemAdmin && (
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="mb-1 flex h-[34px] items-center gap-2.5 rounded-lg border border-ink-3 bg-ink-2/60 px-2.5 text-sm text-sidebar-fg transition-colors hover:bg-ink-2 hover:text-white"
        >
          <Search className="h-4 w-4" strokeWidth={1.9} />
          <span className="flex-1 text-left">Search</span>
          <kbd className="rounded border border-ink-3 px-1 text-[11px] text-sidebar-label">{isMac ? "⌘K" : "Ctrl K"}</kbd>
        </button>
      )}

      <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto">
        {groups.map((group, i) => (
          <div key={group.label ?? i} className="space-y-0.5">
            {group.label && <div className="px-2.5 pb-1 pt-4 text-xs text-sidebar-label">{group.label}</div>}
            {group.items.map((item) => (
              <SidebarLink key={item.to + item.label} item={item} counts={counts} />
            ))}
          </div>
        ))}
      </nav>

      <div className="space-y-0.5 pt-4">
        {!isSystemAdmin && (
          <>
            <button
              ref={bellRef}
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              aria-expanded={bellOpen}
              aria-haspopup="dialog"
              className={clsx(
                "flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors",
                bellOpen ? "bg-ink-2 text-white" : "text-sidebar-fg hover:bg-[#1a1d24] hover:text-white",
              )}
            >
              <Bell className={clsx("h-4 w-4", bellOpen && "text-iris-light")} strokeWidth={1.9} />
              <span className="flex-1 text-left">Notifications</span>
              {counts.notifications > 0 && (
                <span className="tnum rounded-full bg-[#f97066]/15 px-[7px] text-xs font-semibold leading-5 text-[#f97066]">{counts.notifications}</span>
              )}
            </button>
            <NotificationsPopover open={bellOpen} onClose={() => setBellOpen(false)} anchorRef={bellRef} />
          </>
        )}
        {footer.map((item) => (
          <SidebarLink key={item.to} item={item} counts={counts} />
        ))}
        {user && (
          <div className="mt-2.5 flex items-center gap-2.5 border-t border-ink-2 px-1.5 pt-3">
            <Avatar firstName={user.firstName} lastName={user.lastName} className="!bg-[#2b2f3a] !text-white" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-white">
                {user.firstName} {user.lastName}
              </p>
              <p className="text-xs">{roleLabel(user.role, isAssistantManager)}</p>
            </div>
            <button
              onClick={() => logoutMutation.mutate()}
              aria-label="Log out"
              title="Log out"
              className="rounded-lg p-1.5 text-sidebar-fg transition-colors hover:bg-ink-2 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
