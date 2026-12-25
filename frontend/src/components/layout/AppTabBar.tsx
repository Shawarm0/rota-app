import { useEffect, useLayoutEffect, useRef, useState } from "react";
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

// The app only lets people swipe back where atRoot is false. iOS only takes the picture of a page it shows
// under that swipe if swiping back is allowed as the page is left, so without this a tab's own page would
// be blank until the swipe was over. So it's allowed from the moment something that may open a page is
// touched. Touches near the edge are left out: they may be a swipe, and here there's nothing to go back to.
const EDGE = 44;
function useSwipeBackPicture(native: boolean, sent: string) {
  const latest = useRef(sent);
  useLayoutEffect(() => {
    latest.current = sent;
  }, [sent]);
  const allow = useRef(() => Promise.resolve());
  useEffect(() => {
    if (!native) return;
    let timer = 0;
    const send = (tabs: object) => askApp("tabs", tabs).then(() => {}, () => {});
    // Still on the tab's own page a moment later: nothing was opened
    const putBack = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = 0;
        void send(JSON.parse(latest.current));
      }, 700);
    };
    allow.current = () => {
      const now = JSON.parse(latest.current);
      if (!now.atRoot || now.covered) return Promise.resolve();
      putBack();
      return send({ ...now, atRoot: false });
    };
    const down = (e: TouchEvent) => {
      if (e.touches[0].clientX > EDGE && (e.target as Element).closest?.("a[href], button")) void allow.current();
    };
    const up = () => {
      if (timer) putBack();
    };
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("touchend", up, { passive: true });
    return () => {
      window.clearTimeout(timer);
      allow.current = () => Promise.resolve();
      document.removeEventListener("touchstart", down);
      document.removeEventListener("touchend", up);
    };
  }, [native]);
  return allow;
}

// In the iPhone app, its own tab bar (SF Symbols, and Liquid Glass on newer iPhones) takes the web one's
// place, with a native More sheet. The page tells the app what to show; the app asks the page to move
// when a tab is tapped. An app too old for this, or a tab opened over the app (such as "Sign in as"),
// keeps the web one.
export function AppTabBar() {
  const [native, setNative] = useState(true);
  const { user, isAssistantManager, counts, pathname: page, tabs, more, activeTab, moreActive, support } = usePhoneNav();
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
    selected: activeTab ? tabs.findIndex((t) => t.to === activeTab) : moreActive ? tabs.length : null,
    // A tab's own page has nothing to swipe back to, and nor does a page under an open sheet
    atRoot: covered || [...tabs, ...more].some((i) => i.to === page),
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

  const allowSwipeBack = useSwipeBackPicture(native, sent);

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
      onAppAction("navigate", async (path) => {
        await allowSwipeBack.current();
        navigate(String(path), { state: TAB_STATE });
      }),
      // The tab already showing was tapped again
      onAppAction("top", () => window.scrollTo({ top: 0, behavior: "smooth" })),
      // Pulled down to refresh: what's on the page is fetched again, without reloading it
      onAppAction("refresh", () => queryClient.refetchQueries({ type: "active" })),
      onAppAction("logout", () => logOut()),
      onAppAction("support", () => openSupport()),
    ];
    return () => stops.forEach((stop) => stop());
  }, [native, navigate, queryClient, logOut, allowSwipeBack]);

  return native ? null : <BottomNav />;
}
