import { useEffect, useRef, type ComponentType, type ReactNode } from "react";
import clsx from "clsx";
import { haptic } from "../lib/appBridge";

export interface SwipeAction {
  label: string;
  icon?: ComponentType<{ className?: string }>;
  tone: "ok" | "bad" | "iris" | "gray";
  onAction: () => void;
}

const toneClass = {
  ok: "bg-ok text-white",
  bad: "bg-bad text-white",
  iris: "bg-iris text-white",
  gray: "bg-fg-3 text-white",
};

// The width a revealed action takes, and how far a swipe has to go to do it straight away
const REVEAL = 84;
const FULL = 0.5;

// One row open at a time, as in Mail
let closeOpenRow: (() => void) | null = null;

// A row that slides sideways to show an action: right for the leading one (approve, say), left for the
// trailing one (decline, delete). A long swipe does it; a short one leaves the button showing. Tapping
// the row works as it always does, and each screen keeps a tap route to every action, so nothing here is
// the only way to do anything. VoiceOver and the keyboard get each action as a button after the row.
export function SwipeRow({ leading, trailing, children, className }: { leading?: SwipeAction; trailing?: SwipeAction; children: ReactNode; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const g = useRef({ x0: 0, y0: 0, base: 0, offset: 0, mode: "idle" as "idle" | "maybe" | "drag" | "scroll", armed: false, swallowClick: false, id: -1 });

  const place = (x: number, animate: boolean) => {
    const el = face.current;
    if (!el) return;
    g.current.offset = x;
    el.style.transition = animate ? "transform 220ms cubic-bezier(.2,.8,.2,1)" : "none";
    el.style.transform = x ? `translate3d(${x}px,0,0)` : "";
    const w = wrap.current;
    if (w) w.dataset.side = x > 0 ? "leading" : x < 0 ? "trailing" : "";
  };
  const close = () => {
    place(0, true);
    g.current.base = 0;
    if (closeOpenRow === close) closeOpenRow = null;
  };
  useEffect(() => () => {
    if (closeOpenRow === close) closeOpenRow = null;
  });

  // Focusing an action's button (keyboard, VoiceOver) slides the row open, so it's seen as well as read
  const reveal = (x: number) => {
    if (closeOpenRow && closeOpenRow !== close) closeOpenRow();
    place(x, true);
    g.current.base = x;
    closeOpenRow = close;
  };

  const run = (a: SwipeAction) => {
    haptic("success");
    close();
    a.onAction();
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (closeOpenRow && closeOpenRow !== close) closeOpenRow();
    g.current = { ...g.current, x0: e.clientX, y0: e.clientY, mode: "maybe", armed: false, swallowClick: false, id: e.pointerId };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current;
    if (s.mode === "idle" || s.mode === "scroll" || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x0;
    const dy = e.clientY - s.y0;
    if (s.mode === "maybe") {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
        s.mode = "scroll";
        return;
      }
      if (Math.abs(dx) < 8) return;
      s.mode = "drag";
      face.current?.setPointerCapture(e.pointerId);
    }
    const width = wrap.current?.clientWidth ?? 360;
    let x = s.base + dx;
    // Only the sides that have an action move freely; the other resists
    if (x > 0 && !leading) x = Math.min(x / 4, 24);
    if (x < 0 && !trailing) x = Math.max(x / 4, -24);
    place(x, false);
    const armed = Math.abs(x) > width * FULL && !!(x > 0 ? leading : trailing);
    if (armed !== s.armed) {
      s.armed = armed;
      if (armed) haptic("light");
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = g.current;
    if (e.pointerId !== s.id) return;
    const wasDrag = s.mode === "drag";
    s.mode = "idle";
    if (!wasDrag) return;
    s.swallowClick = true;
    const x = s.offset;
    if (s.armed) {
      run(x > 0 ? leading! : trailing!);
      return;
    }
    if (x > REVEAL * 0.6 && leading) {
      place(REVEAL, true);
      s.base = REVEAL;
      closeOpenRow = close;
    } else if (x < -REVEAL * 0.6 && trailing) {
      place(-REVEAL, true);
      s.base = -REVEAL;
      closeOpenRow = close;
    } else close();
  };

  return (
    <div ref={wrap} className={clsx("group/swipe relative overflow-hidden", className)}>
      {leading && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => run(leading)}
          className={clsx("absolute inset-y-0 left-0 hidden w-full items-center justify-start gap-1.5 pl-5 text-[15px] font-semibold group-data-[side=leading]/swipe:flex", toneClass[leading.tone])}
        >
          {leading.icon && <leading.icon className="h-5 w-5" />}
          {leading.label}
        </button>
      )}
      {trailing && (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => run(trailing)}
          className={clsx("absolute inset-y-0 right-0 hidden w-full items-center justify-end gap-1.5 pr-5 text-[15px] font-semibold group-data-[side=trailing]/swipe:flex", toneClass[trailing.tone])}
        >
          {trailing.icon && <trailing.icon className="h-5 w-5" />}
          {trailing.label}
        </button>
      )}
      <div
        ref={face}
        className="relative bg-white [touch-action:pan-y]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          // The tap that ends a swipe, or closes an open row, isn't a tap on the row
          if (g.current.swallowClick || g.current.base !== 0) {
            e.preventDefault();
            e.stopPropagation();
            g.current.swallowClick = false;
            if (g.current.base !== 0) close();
          }
        }}
      >
        {children}
      </div>
      {leading && (
        <button type="button" className="sr-only" onFocus={() => reveal(REVEAL)} onBlur={close} onClick={() => run(leading)}>
          {leading.label}
        </button>
      )}
      {trailing && (
        <button type="button" className="sr-only" onFocus={() => reveal(-REVEAL)} onBlur={close} onClick={() => run(trailing)}>
          {trailing.label}
        </button>
      )}
    </div>
  );
}
