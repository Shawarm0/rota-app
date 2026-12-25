import { useLayoutEffect } from "react";
import { useNavigate } from "react-router-dom";

// How the phone moves between pages, as an app does: a page opened from another slides in over it, and
// going back slides it off again. Tabs switch without moving. PhoneRouter plays it.

export type PageMove = "push" | "pop";

// How far down the page being left was, when a back button in the app was pressed
let backPressedAt: number | null = null;

// Whether the navigation just made came from a back button in the app, and from how far down (read once)
export function consumeBackPress() {
  const was = backPressedAt;
  backPressedAt = null;
  return was;
}

// Where the browser can't slide two pages at once (before iOS 18), the new page slides in on its own:
// which way, for AppLayout (read once)
let simpleMove: PageMove | null = null;
export function setSimpleMove(move: PageMove | null) {
  simpleMove = move;
}
export function consumeSimpleMove() {
  const was = simpleMove;
  simpleMove = null;
  return was;
}

// History entries made by this app carry an index; 0 is the page the app was opened on
const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;

// Whether this page was opened from another page of the app
export const openedInside = () => historyIndex() > 0;

// What each page visited is called, by its place in the history, so a back button names the page it
// really goes to: a shift opened from Home says Home, not Schedule
const names = new Map<number, string>();
export function usePageName(name: string | undefined) {
  useLayoutEffect(() => {
    if (name) names.set(historyIndex(), name);
  }, [name]);
}
export function previousPageName() {
  const index = historyIndex();
  return index > 0 ? names.get(index - 1) : undefined;
}

// Back to the page this one was opened from, or to `fallback` when it was opened directly (from a
// notification, say, or a link)
export function useGoBack(fallback: string) {
  const navigate = useNavigate();
  return () => {
    backPressedAt = window.scrollY;
    if (historyIndex() > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  };
}

// Links from the tab bar say so, so switching tabs doesn't slide
export const TAB_STATE = { tab: true } as const;
export const isTabNavigation = (state: unknown) => !!(state && typeof state === "object" && (state as { tab?: boolean }).tab);
