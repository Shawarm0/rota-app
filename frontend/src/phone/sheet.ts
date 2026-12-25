import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { isAndroid, reducedMotion } from "../lib/platform";

// How every sheet on a phone moves: it rises, follows a finger pulling it down (from its top, or from
// its content once that's scrolled to the top), closes when thrown, and slides away when it goes.
//
// The overlay holds a backdrop marked data-backdrop and the sheet itself; the part that always drags is
// marked data-sheet-handle.

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
// Pixels per millisecond: a flick this quick closes the sheet however far it has gone
const FLICK = 0.5;

interface SheetOptions {
  open: boolean;
  overlay: RefObject<HTMLElement | null>;
  sheet: RefObject<HTMLElement | null>;
  // Asks to close, which may first ask about unsaved changes
  onClose: () => void | Promise<void>;
  // Closing would ask first, so a pulled sheet settles back while it does
  dirty?: boolean;
  // A dialog that's only a sheet below a width (Modal): checked when it opens
  isSheet?: () => boolean;
}

export function useSheet({ open, overlay, sheet, onClose, dirty, isSheet }: SheetOptions) {
  const latest = useRef({ onClose, dirty, isSheet });
  latest.current = { onClose, dirty, isSheet };
  // Where a finger left it, for the slide away to carry on from
  const pulled = useRef({ y: 0, speed: 0 });

  useBackToClose(open, () => latest.current.onClose());

  useLayoutEffect(() => {
    const layer = overlay.current;
    const panel = sheet.current;
    if (!open || !layer || !panel || latest.current.isSheet?.() === false) return;
    pulled.current = { y: 0, speed: 0 };
    // Taking an element off the page forgets how far it was scrolled
    const scrolls = new Map<Element, number>();
    const onScroll = (e: Event) => e.target instanceof Element && scrolls.set(e.target, e.target.scrollTop);
    layer.addEventListener("scroll", onScroll, { capture: true, passive: true });
    const stopDragging = followFinger(layer, panel, pulled.current, latest);
    const stopFitting = fitKeyboard(panel);
    return () => {
      stopFitting();
      layer.removeEventListener("scroll", onScroll, { capture: true });
      stopDragging();
      slideAway(layer, panel, pulled.current, scrolls);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

// The iPhone's keyboard covers the page (Android's shrinks it: lib/platform.ts), so the sheet makes room
// above it and carries on behind, as the keyboard is see-through. Safari also scrolls the page behind to
// bring the field into view, which it needn't: the page stays where it was.
function fitKeyboard(panel: HTMLElement) {
  const seen = window.visualViewport;
  if (!seen || isAndroid) return () => {};
  const top = window.scrollY;
  const typing = () => panel.contains(document.activeElement) && !!document.activeElement?.matches("input, textarea, select");
  const hold = () => typing() && Math.abs(window.scrollY - top) > 1 && window.scrollTo(0, top);
  const fit = () => {
    const covered = document.documentElement.clientHeight - seen.height;
    // Less what the sheet already leaves for the home bar
    panel.style.paddingBottom = typing() && covered > 120 ? `${Math.round(covered) - 20}px` : "";
    // A long form keeps the field being typed in on screen
    if (typing()) document.activeElement?.scrollIntoView({ block: "nearest" });
    hold();
  };
  seen.addEventListener("resize", fit);
  window.addEventListener("scroll", hold, { passive: true });
  return () => {
    seen.removeEventListener("resize", fit);
    window.removeEventListener("scroll", hold);
    if (Math.abs(window.scrollY - top) > 1) window.scrollTo(0, top);
  };
}

// React has taken the sheet off the page. Its own elements go back for as long as it takes them to slide
// away: seen, but not there for taps, the keyboard or a screen reader.
function slideAway(layer: HTMLElement, panel: HTMLElement, from: { y: number; speed: number }, scrolls: Map<Element, number>) {
  queueMicrotask(() => {
    // Still in use: React's development double-run of effects
    if (layer.isConnected || reducedMotion() || document.visibilityState !== "visible") return;
    for (const el of [layer, ...layer.querySelectorAll("[id], [role], [aria-modal]")]) {
      el.removeAttribute("id");
      el.removeAttribute("role");
      el.removeAttribute("aria-modal");
    }
    layer.inert = true;
    layer.setAttribute("aria-hidden", "true");
    layer.style.pointerEvents = "none";
    const backdrop = layer.querySelector<HTMLElement>("[data-backdrop]");
    panel.style.animation = "none";
    panel.style.transition = "none";
    if (backdrop) backdrop.style.animation = "none";
    document.body.append(layer);
    for (const [el, top] of scrolls) el.scrollTop = top;

    const left = Math.max(panel.offsetHeight - from.y, 1);
    const duration = from.speed > FLICK ? Math.min(Math.max(left / from.speed, 120), 260) : 260;
    const timing: KeyframeAnimationOptions = { duration, easing: from.speed > FLICK ? "ease-out" : EASE, fill: "forwards" };
    // A little past the bottom, so its shadow goes too
    panel.animate([{ transform: `translate3d(0, ${from.y}px, 0)` }, { transform: "translate3d(0, calc(100% + 24px), 0)" }], timing);
    backdrop?.animate([{ opacity: getComputedStyle(backdrop).opacity }, { opacity: 0 }], timing);
    window.setTimeout(() => layer.remove(), duration);
  });
}

// What scrolls under the finger, inside the sheet
function scrollerOf(el: Element | null, within: Element) {
  for (let e = el; e && e !== within.parentElement; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  }
  return null;
}

function followFinger(
  layer: HTMLElement,
  panel: HTMLElement,
  out: { y: number; speed: number },
  latest: RefObject<Pick<SheetOptions, "onClose" | "dirty">>,
) {
  let g: { x: number; y: number; handle: boolean; scroller: Element | null; active: boolean; lastY: number; lastAt: number; speed: number } | null = null;
  const backdrop = layer.querySelector<HTMLElement>("[data-backdrop]");

  const place = (y: number) => {
    out.y = y;
    panel.style.animation = "none";
    panel.style.transition = "none";
    panel.style.transform = y > 0 ? `translate3d(0, ${y}px, 0)` : "";
    if (backdrop) {
      backdrop.style.animation = "none";
      backdrop.style.transition = "none";
      backdrop.style.opacity = String(1 - Math.min(y / panel.offsetHeight, 1));
    }
  };
  const settle = () => {
    out.y = 0;
    out.speed = 0;
    panel.style.transition = `transform 320ms ${EASE}`;
    panel.style.transform = "";
    if (backdrop) {
      backdrop.style.transition = "opacity 320ms";
      backdrop.style.opacity = "1";
    }
  };

  const onStart = (e: TouchEvent) => {
    const target = e.target as HTMLElement;
    if (e.touches.length !== 1 || target.closest("input[type=range], [data-no-sheet-drag]")) {
      if (g?.active) settle();
      g = null;
      return;
    }
    const t = e.touches[0];
    g = { x: t.clientX, y: t.clientY, handle: !!target.closest("[data-sheet-handle]"), scroller: scrollerOf(target, panel), active: false, lastY: t.clientY, lastAt: e.timeStamp, speed: 0 };
  };
  const onMove = (e: TouchEvent) => {
    if (!g) return;
    const t = e.touches[0];
    const dx = t.clientX - g.x;
    const dy = t.clientY - g.y;
    if (!g.active) {
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
      // Sideways, up, or down through content that has further to scroll: not ours
      const scrolled = !g.handle && !!g.scroller && g.scroller.scrollTop > 0;
      if (Math.abs(dx) > Math.abs(dy) || dy < 0 || scrolled || !e.cancelable) {
        g = null;
        return;
      }
      g.active = true;
      g.y = t.clientY;
    }
    e.preventDefault();
    const gap = e.timeStamp - g.lastAt;
    if (gap > 0) g.speed = 0.6 * ((t.clientY - g.lastY) / gap) + 0.4 * g.speed;
    g.lastY = t.clientY;
    g.lastAt = e.timeStamp;
    place(Math.max(0, t.clientY - g.y));
  };
  const onEnd = (e: TouchEvent) => {
    const was = g;
    g = null;
    if (!was?.active) return;
    // Held still before letting go: that's a choice of place, not a throw
    const speed = e.timeStamp - was.lastAt > 80 ? 0 : was.speed;
    const closes = e.type !== "touchcancel" && speed > -0.2 && (speed > FLICK || out.y > panel.offsetHeight * 0.4 || out.y > 260);
    if (!closes) return settle();
    if (latest.current.dirty) {
      settle();
      void latest.current.onClose();
      return;
    }
    out.speed = Math.max(speed, 0);
    void latest.current.onClose();
    // Whoever owns it may keep it open (still saving, say)
    window.setTimeout(() => layer.isConnected && !layer.inert && settle(), 60);
  };

  panel.addEventListener("touchstart", onStart, { passive: true });
  panel.addEventListener("touchmove", onMove, { passive: false });
  panel.addEventListener("touchend", onEnd);
  panel.addEventListener("touchcancel", onEnd);
  return () => {
    panel.removeEventListener("touchstart", onStart);
    panel.removeEventListener("touchmove", onMove);
    panel.removeEventListener("touchend", onEnd);
    panel.removeEventListener("touchcancel", onEnd);
  };
}

// Chrome's way of hearing Android's Back button or gesture without adding pages to the history
interface CloseWatcher extends EventTarget {
  destroy: () => void;
}
declare global {
  interface Window {
    CloseWatcher?: new () => CloseWatcher;
  }
}

// On Android, Back closes what's open over the page before it leaves the page
export function useBackToClose(open: boolean, onClose: () => void | Promise<void>) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const Watcher = window.CloseWatcher;
    if (!open || !isAndroid || !Watcher) return;
    let gone = false;
    let watcher: CloseWatcher | null = null;
    const watch = () => {
      watcher = new Watcher();
      watcher.addEventListener("close", async () => {
        // Each hears Back once. If it stayed open (they kept editing), listen again.
        await close.current();
        window.setTimeout(() => !gone && watch(), 0);
      });
    };
    watch();
    return () => {
      gone = true;
      watcher?.destroy();
    };
  }, [open]);
}
