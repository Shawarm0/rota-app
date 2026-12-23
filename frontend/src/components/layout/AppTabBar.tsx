import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useLogout } from "../../hooks/useAuth";
import { roleLabel, type NavItem } from "../../lib/navigation";
import { openSupport } from "../../lib/support";
import { askApp, onAppAction } from "../../lib/appBridge";
import { usePhoneNav } from "../../hooks/usePhoneNav";
import { BottomNav } from "./BottomNav";
import { TAB_STATE } from "../../phone/nav";

interface AppTab {
  path: string;
  label: string;
  // An SF Symbol
  symbol: string;
  badge: number;
}

// A page belongs to a tab as the website's links decide it
const isOn = (pathname: string, item: NavItem) => pathname === item.to || (!item.end && pathname.startsWith(`${item.to}/`));

// A sheet or dialog is open over the page. Native sheets cover the tab bar, so the app's bar steps
// aside for these too, rather than sit over their buttons.
function useCovered() {
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    const check = () => setCovered(!!document.querySelector('[aria-modal="true"]'));
    check();
    const watch = new MutationObserver(check);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  return covered;
}

// In the iPhone app, its own tab bar (SF Symbols, and Liquid Glass on newer iPhones) takes the web one's
// place, with a native More sheet. The page tells the app what to show; the app asks the page to move
// when a tab is tapped. An app too old for this, or a tab opened over the app (such as "Sign in as"),
// keeps the web one.
export function AppTabBar() {
  const [native, setNative] = useState(true);
  const { user, isAssistantManager, counts, pathname, tabs, more, support } = usePhoneNav();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { mutate: logOut } = useLogout();
  const covered = useCovered();

  const toTab = (item: NavItem): AppTab => ({
    path: item.to,
    label: item.label,
    symbol: item.symbol,
    badge: item.badge ? counts[item.badge] : 0,
  });
  const page = pathname.replace(/(.)\/$/, "$1");
  const tabIndex = tabs.findIndex((t) => isOn(page, t));
  const sent = JSON.stringify({
    tabs: tabs.map(toTab),
    more: more.map(toTab),
    // As on the website: More shows a dot while there are unread notifications
    moreDot: counts.notifications > 0,
    person: user
      ? {
          name: `${user.firstName} ${user.lastName}`,
          role: roleLabel(user.role, isAssistantManager),
          initials: `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`.toUpperCase(),
        }
      : null,
    support: !!support?.enabled,
    // The tab this page is under; tabs.length for More, null for none
    selected: tabIndex >= 0 ? tabIndex : more.some((i) => isOn(page, i)) ? tabs.length : null,
    // A tab's own page has nothing to swipe back to
    atRoot: [...tabs, ...more].some((i) => i.to === page),
    // The rota builder saves as it goes, and has its own gestures
    refreshable: !page.startsWith("/manager/rota-builder"),
    covered,
  });

  useEffect(() => {
    if (!native) return;
    const html = document.documentElement;
    html.classList.add("app-tabs");
    askApp<{ height: number }>("tabs", JSON.parse(sent))
      .then(({ height }) => {
        html.style.setProperty("--app-tabbar", `${height}px`);
        // What the phone's own screens put their bottom bars above
        html.style.setProperty("--phone-tabbar", `${height}px`);
      })
      .catch(() => {
        html.classList.remove("app-tabs");
        setNative(false);
      });
  }, [sent, native]);

  // Gone (signed out, or turned sideways to the sidebar): so is the app's bar
  useEffect(() => {
    if (!native) return;
    return () => {
      document.documentElement.classList.remove("app-tabs");
      document.documentElement.style.removeProperty("--phone-tabbar");
      askApp("tabs", null).catch(() => {});
    };
  }, [native]);

  useEffect(() => {
    if (!native) return;
    const stops = [
      onAppAction("navigate", (path) => navigate(String(path), { state: TAB_STATE })),
      // The tab already showing was tapped again
      onAppAction("top", () => window.scrollTo({ top: 0, behavior: "smooth" })),
      // Pulled down to refresh: what's on the page is fetched again, without reloading it
      onAppAction("refresh", () => queryClient.refetchQueries({ type: "active" })),
      onAppAction("logout", () => logOut()),
      onAppAction("support", () => openSupport()),
    ];
    return () => stops.forEach((stop) => stop());
  }, [native, navigate, queryClient, logOut]);

  return native ? null : <BottomNav />;
}
