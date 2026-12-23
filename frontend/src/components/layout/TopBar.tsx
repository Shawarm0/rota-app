import { Bell, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { useUnreadCount } from "../../hooks/useNotifications";
import { useAuthStore } from "../../stores/authStore";
import { Avatar } from "../ui/Avatar";
import { useOverlays } from "../../lib/overlays";

interface TopBarProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  // Small line above the title, e.g. today's date or the section a page belongs to
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
}

// Page header. Desktop: large title with actions on the right. Phone: a sticky bar with notifications and
// the signed-in person, and the actions on their own row underneath.
export function TopBar({ title, subtitle, eyebrow, actions }: TopBarProps) {
  const user = useAuthStore((s) => s.user);
  // The system admin doesn't get notifications
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const { data: unreadCount } = useUnreadCount(!isSystemAdmin);
  const setSearchOpen = useOverlays((s) => s.setSearchOpen);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/90 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+12px)] backdrop-blur-md md:static md:border-0 md:bg-transparent md:px-8 md:pb-5 md:pt-7 md:backdrop-blur-none">
        <div className="flex items-center justify-between gap-4 md:items-end">
          <div className="min-w-0">
            {eyebrow && <p className="mb-0.5 text-[13px] text-fg-3 md:mb-1">{eyebrow}</p>}
            <h1 className="truncate text-[22px] font-semibold leading-7 tracking-[-0.02em] text-fg md:text-[26px] md:leading-8 md:tracking-[-0.025em] max-md:ios:line-clamp-2 max-md:ios:whitespace-normal max-md:ios:text-[26px] max-md:ios:font-bold max-md:ios:leading-[31px] max-md:ios:tracking-normal">
              {title}
            </h1>
            {subtitle && <p className="mt-0.5 truncate text-[13px] text-fg-3">{subtitle}</p>}
          </div>
          {actions && <div className="hidden flex-shrink-0 items-center gap-2 md:flex">{actions}</div>}
          <div className="flex flex-shrink-0 items-center gap-2 md:hidden">
            {!isSystemAdmin && (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-fg"
              >
                <Search className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </button>
            )}
            {!isSystemAdmin && (
              <Link
                to="/notifications"
                aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
                className="relative flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-fg"
              >
                <Bell className="h-[18px] w-[18px]" strokeWidth={1.9} />
                {unreadCount ? (
                  <span className="absolute right-2.5 top-2 h-[7px] w-[7px] rounded-full bg-[#f04438] ring-2 ring-white" />
                ) : null}
              </Link>
            )}
            {user && (
              <Link to="/settings" aria-label="Settings">
                <Avatar userId={user.id} firstName={user.firstName} lastName={user.lastName} size="lg" self />
              </Link>
            )}
          </div>
        </div>
      </header>
      {actions && <div className="flex flex-wrap items-center gap-2 px-4 pb-1 pt-3 md:hidden [&>*]:flex-1 [&>*]:sm:flex-none">{actions}</div>}
    </>
  );
}
