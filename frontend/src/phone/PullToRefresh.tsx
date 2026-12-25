import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { haptic } from "../lib/appBridge";
import { isAndroid, isInstalled } from "../lib/platform";

// How far to pull before letting go refreshes, and where the spinner waits while it does
const TRIGGER = 72;
const REST = 56;

// Pulling a page down fetches what's on it again, with a spinner that follows the finger. The iPhone app
// has the phone's own, and Safari reloads by itself, so this is for Android and home-screen web apps
// (which globals.css stops from reloading the whole page).
export function PullToRefresh() {
  const spinner = useRef<HTMLDivElement>(null);
  const client = useQueryClient();
  const { pathname } = useLocation();
  // The rota builder saves as it goes, and has its own gestures
  const on = (isAndroid || isInstalled) && !pathname.startsWith("/manager/rota-builder");

  useEffect(() => {
    const el = spinner.current;
    if (!on || !el) return;
    let start: { x: number; y: number } | null = null;
    let pull = 0;
    let busy = false;

    const draw = (y: number, ms = 0) => {
      el.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.2, 0, 0, 1), opacity ${ms}ms` : "none";
      el.style.transform = `translate3d(-50%, ${y}px, 0)`;
      el.style.opacity = String(Math.min(y / 40, 1));
      el.style.setProperty("--pulled", `${Math.min(y / TRIGGER, 1) * 270}deg`);
    };
    const away = () => {
      draw(0, 200);
      el.dataset.busy = "";
    };
    const onStart = (e: TouchEvent) => {
      const open = document.querySelector('[aria-modal="true"], [role="dialog"]');
      start = !busy && e.touches.length === 1 && window.scrollY <= 0 && !open ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      pull = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!pull && (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 0)) {
        if (Math.abs(dx) > 6 || dy < -6) start = null;
        return;
      }
      const before = pull;
      // Heavier the further it goes
      pull = dy > 0 ? 120 * (1 - Math.exp(-dy / 160)) : 0;
      if (before < TRIGGER && pull >= TRIGGER) haptic("light");
      draw(pull);
    };
    const onEnd = async () => {
      if (!start) return;
      start = null;
      if (pull < TRIGGER) return pull > 0 && draw(0, 200);
      busy = true;
      el.dataset.busy = "true";
      draw(REST, 200);
      // Long enough to be seen
      await Promise.all([client.refetchQueries({ type: "active" }), new Promise((r) => window.setTimeout(r, 500))]).catch(() => {});
      busy = false;
      away();
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [on, client]);

  if (!on) return null;
  return (
    <div
      ref={spinner}
      data-busy=""
      aria-hidden="true"
      className="group pointer-events-none fixed left-1/2 top-[calc(env(safe-area-inset-top)-44px)] z-40 flex h-10 w-10 items-center justify-center rounded-full bg-white opacity-0 shadow-pop [transform:translate3d(-50%,0,0)] md:hidden"
    >
      <span className="h-5 w-5 rounded-full border-[2.5px] border-iris border-t-transparent [transform:rotate(var(--pulled,0deg))] group-data-[busy=true]:animate-spin" />
    </div>
  );
}
