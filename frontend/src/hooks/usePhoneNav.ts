import { useLocation } from "react-router-dom";
import { useAuthStore } from "../stores/authStore";
import { useFeatures } from "./useFeatures";
import { usePermissions } from "./usePermissions";
import { useNavCounts } from "./useNavCounts";
import { mobileTabs } from "../lib/navigation";
import { useSupportConfig } from "../lib/support";

// What the phone's tab bar holds, here and in the iPhone app's own (AppTabBar): four tabs for the
// screens people use most, and More for the rest
export function usePhoneNav() {
  const user = useAuthStore((s) => s.user);
  const { isManager, isAssistantManager } = usePermissions();
  const isSystemAdmin = user?.role === "SYSTEM_ADMIN";
  const counts = useNavCounts();
  const { has } = useFeatures();
  const { pathname } = useLocation();
  const { tabs, more: allMore } = mobileTabs({ isOwner: user?.role === "OWNER", isManager, isAssistantManager, isSystemAdmin, has });
  // Pages they've hidden from their sidebar are left out of More too (Settings always stays)
  const hidden = new Set(user?.navLayout?.hidden ?? []);
  const more = allMore.filter((i) => i.to === "/settings" || !hidden.has(i.to));
  const moreActive = more.some((i) => pathname.startsWith(i.to));
  const { data: support } = useSupportConfig();
  return { user, isAssistantManager, counts, pathname, tabs, more, moreActive, support };
}
