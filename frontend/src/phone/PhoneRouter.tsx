import { startTransition, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory, type Location, type NavigationType } from "react-router";
import { consumeBackPress, isTabNavigation, setSimpleMove, type PageMove } from "./nav";
import { isAndroid, reducedMotion } from "../lib/platform";

interface Place {
  action: NavigationType;
  location: Location;
}

// Back swipes the browser has already drawn itself (Safari, the iPhone app, Android's preview of the
// page behind) mustn't be animated again
let drawnByBrowser = false;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (e) => (drawnByBrowser = (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true), { capture: true });
}

function moveFor(from: Place, to: Place, pressed: boolean, swiped: boolean): PageMove | null {
  if (window.innerWidth >= 768 || from.location.pathname === to.location.pathname) return null;
  // "/" has nothing on it: it sends each person on to their own first page
  if (to.location.pathname === "/") return null;
  if (to.action === "PUSH") return isTabNavigation(to.location.state) ? null : "push";
  if (pressed) return "pop";
  // Android's own Back button, which draws nothing. iPhones only have the swipe, which does.
  return to.action === "POP" && isAndroid && !swiped ? "pop" : null;
}

let running: ViewTransition | null = null;

// The app's router. On phones, moving to a page slides it over the last one, both really there, as a
// native app's do (globals.css has the motion, iPhone's or Android's). Everywhere else it's React
// Router's own BrowserRouter.
export function PhoneRouter({ children }: { children: ReactNode }) {
  const [history] = useState(() => createBrowserHistory({ window, v5Compat: true }));
  const [place, setPlace] = useState<Place>(() => ({ action: history.action, location: history.location }));
  const current = useRef(place);
  // The browser is taking its picture of the page being left, and will ask for the next one in a moment
  const waiting = useRef(false);

  // On phones AppLayout puts each page back where it was. The browser doing it too would move the page
  // being left before it slides away. iPhones have to be left to it though: swiping back shows a picture of
  // the page behind, and without this it's blank unless both pages happen to be scrolled the same.
  useLayoutEffect(() => {
    if (window.innerWidth < 768 && isAndroid) window.history.scrollRestoration = "manual";
  }, []);

  // Browsers give a page no touches while it's being slid. Touching the screen ends the slide, so a quick
  // tap or scroll on the page arriving isn't lost.
  useEffect(() => {
    const finish = () => running?.skipTransition();
    window.addEventListener("pointerdown", finish, { capture: true, passive: true });
    return () => window.removeEventListener("pointerdown", finish, { capture: true });
  }, []);

  useLayoutEffect(
    () =>
      history.listen(({ action, location }) => {
        const next = { action, location };
        const pressedAt = consumeBackPress();
        // On an iPhone, going back without pressing anything in the app is a swipe (older ones don't say so)
        const swiped = drawnByBrowser || (action === "POP" && pressedAt === null && !isAndroid && window.innerWidth < 768);
        drawnByBrowser = false;
        const move = moveFor(current.current, next, pressedAt !== null, swiped);
        current.current = next;
        // Moved on again before then (a redirect, say): that same slide shows wherever it ended up. Setting
        // the place here too would have the slide put the older one back afterwards.
        if (waiting.current) return;
        // The browser takes its picture away as soon as anything is drawn, so the page has to be there by then
        if (swiped) return flushSync(() => setPlace(next));
        const still = !move || reducedMotion() || document.visibilityState !== "visible";
        if (still || !document.startViewTransition) {
          setSimpleMove(still ? null : move);
          startTransition(() => setPlace(next));
          return;
        }
        // iPhones have already scrolled to where the page behind was
        if (move === "pop" && pressedAt !== null) window.scrollTo(0, pressedAt);
        const html = document.documentElement;
        html.dataset.move = move;
        waiting.current = true;
        const transition = document.startViewTransition(() => {
          waiting.current = false;
          flushSync(() => setPlace(current.current));
        });
        running = transition;
        // Interrupted by another move: nothing to say
        transition.ready.catch(() => {});
        transition.finished.catch(() => {}).finally(() => {
          if (running !== transition) return;
          running = null;
          delete html.dataset.move;
        });
      }),
    [history],
  );

  return (
    <Router location={place.location} navigationType={place.action} navigator={history}>
      {children}
    </Router>
  );
}
