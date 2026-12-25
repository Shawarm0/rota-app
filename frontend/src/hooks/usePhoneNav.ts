import { useLocation } from "react-router-dom";
import { openedInside } from "../phone/nav";
import { useAuthStore } from "../stores/authStore";
import { useFeatures } from "./useFeatures";
import { usePermissions } from "./usePermissions";
import { useNavCounts } from "./useNavCounts";
import { mobileTabs, type NavItem } from "../lib/navigation";
import { useSupportConfig } from "../lib/support";

// The tab (or page in More) being looked at, and the one each page visited was under, so going back to a
// page puts it under the same tab again
let lastRoot: string | null = null;
const roots = new Map<string, string>();

// A page belongs to a tab as the website's links decide it
const isUnder = (pathname: string, item: NavItem) => pathname === item.to || (!item.end && pathname.startsWith(`${item.to}/`));

// What the phone's tab bar holds, here and in the iPhone app's own (AppTabBar): four tabs for the
// screens people use most, and More for the rest
export function usePhoneNav() {
  const user = useAuthStore((s) => s.user);
  const { isManager, isAssistantManager } = usePermissions();
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const counts = useNavCounts();
  const { has } = useFeatures();
  const { pathname, key } = useLocation();
  const { tabs, more: allMore } = mobileTabs({ isOwner: user?.role === "OWNER", isManager, isAssistantManager, isSystemAdmin, has });
  // Pages they've hidden from their sidebar are left out of More too (Settings always stays)
  const hidden = new Set(user?.navLayout?.hidden ?? []);
  const more = allMore.filter((i) => i.to === "/settings" || !hidden.has(i.to));
  const page = pathname.replace(/(.)\/$/, "$1");
  const all = [...tabs, ...more];
  // A page opened from a tab stays in that tab, as in a native app: a shift opened from Home is still
  // under Home. Opened directly (a notification, a link), it's under the tab it belongs to.
  const root =
    all.find((i) => i.to === page) ??
    all.find((i) => i.to === (roots.get(key) ?? (openedInside() ? lastRoot : null))) ??
    all.find((i) => isUnder(page, i));
  if (root) {
    lastRoot = root.to;
    roots.set(key, root.to);
  }
  const activeTab = root && tabs.some((t) => t.to === root.to) ? root.to : null;
  const moreActive = !!root && !activeTab;
  const { data: support } = useSupportConfig();
  return { user, isAssistantManager, counts, pathname: page, tabs, more, activeTab, moreActive, support };
}
