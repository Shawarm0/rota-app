import { useNavigate } from "react-router-dom";

// How the phone moves between pages, as an app does: a page opened from another slides in from the
// right, and the back button slides back. Tabs switch without moving. A back swipe (Safari's, or the
// iPhone app's) draws its own animation, so only the back button plays ours.

let backPressed = false;

// Whether the navigation just made came from a back button (read once, by the page animation)
export function consumeBackPress() {
  const was = backPressed;
  backPressed = false;
  return was;
}

// History entries made by this app carry an index; 0 is the page the app was opened on
const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;

// Back to the page this one was opened from, or to `fallback` when it was opened directly (from a
// notification, say, or a link)
export function useGoBack(fallback: string) {
  const navigate = useNavigate();
  return () => {
    backPressed = true;
    if (historyIndex() > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  };
}

// Links from the tab bar say so, so switching tabs doesn't slide
export const TAB_STATE = { tab: true } as const;
export const isTabNavigation = (state: unknown) => !!(state && typeof state === "object" && (state as { tab?: boolean }).tab);
