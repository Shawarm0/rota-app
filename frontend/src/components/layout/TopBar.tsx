import { Bell, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { useUnreadCount } from "../../hooks/useNotifications";
import { useAuthStore } from "../../stores/authStore";
import { Avatar } from "../ui/Avatar";
import { useOverlays } from "../../lib/overlays";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PushPrompt } from "./PushPrompt";
import { signedInAs } from "../../lib/signInAs";
import { inIosApp } from "../../lib/appBridge";
import { LargeTitle, PhoneNavBar, useScrolledPast } from "../../phone/ui";
import { usePageName } from "../../phone/nav";

interface TopBarProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  // Small line above the title, e.g. today's date or the section a page belongs to
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
  // Home: on phones, search, notifications and the signed-in person sit in its top corner (and only there)
  home?: boolean;
  // Phones: an action in the top bar's corner (a "…" menu, say), on pages other than Home
  phoneRight?: React.ReactNode;
}

// Page header. Desktop: large title with actions on the right. Phone: a large title that tucks into the
// top bar as the page scrolls, as in iPhone apps, with the actions on their own row underneath.
export function TopBar({ title, subtitle, eyebrow, actions, home, phoneRight }: TopBarProps) {
  const user = useAuthStore((s) => s.user);
  // The system admin doesn't get notifications
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const { data: unreadCount } = useUnreadCount(!isSystemAdmin);
  const setSearchOpen = useOverlays((s) => s.setSearchOpen);
  const isDesktop = useIsDesktop();
  const { ref: titleRef, past } = useScrolledPast(!isDesktop);
  // For the back button of a page opened from here
  usePageName(home ? "Home" : typeof title === "string" ? title : typeof eyebrow === "string" ? eyebrow : undefined);

  if (!isDesktop) {
    const round = "flex h-9 w-9 items-center justify-center rounded-full bg-white text-fg";
    return (
      <>
        <PhoneNavBar
          title={title}
          showTitle={past}
          right={
            home ? (
              <>
                {!isSystemAdmin && (
                  <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search" className={round}>
                    <Search className="h-[18px] w-[18px]" strokeWidth={1.9} />
                  </button>
                )}
                {!isSystemAdmin && (
                  <Link to="/notifications" aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"} className={`relative ${round}`}>
                    <Bell className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    {unreadCount ? <span className="absolute right-2 top-1.5 h-[7px] w-[7px] rounded-full bg-[#f04438] ring-2 ring-white" /> : null}
                  </Link>
                )}
                {user && (
                  <Link to="/settings" aria-label="Settings" className="ml-1">
                    <Avatar userId={user.id} firstName={user.firstName} lastName={user.lastName} size="md" self />
                  </Link>
                )}
              </>
            ) : (
              phoneRight
            )
          }
        />
        <LargeTitle innerRef={titleRef} title={title} eyebrow={eyebrow} subtitle={subtitle} />
        {/* Home is where phones are asked about notifications */}
        {home && !isSystemAdmin && !signedInAs && !inIosApp() && <PushPrompt phone />}
        {actions && <div className="flex flex-wrap items-center gap-2 px-4 pb-1 [&>*]:flex-1">{actions}</div>}
      </>
    );
  }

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
