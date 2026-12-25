import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { useOverlayLayer } from "../components/ui/Modal";
import type { MenuItem } from "../components/ui/Menu";
import { haptic } from "../lib/appBridge";
import { isAndroid } from "../lib/platform";
import { useBackToClose } from "./sheet";

const HOLD_MS = 420;
const EDGE = 12;

// Holding a row lifts it off the page with a short list of what can be done with it, as phones do. Only
// ever a shortcut: each action is also on the page the row opens.
export function HoldMenu({ items, children, label, className }: { items: MenuItem[]; children: ReactNode; label: string; className?: string }) {
  const row = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState<DOMRect | null>(null);
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  // The finger lifting after a hold isn't a tap on the row
  const held = useRef(false);
  const shown = items.filter((i) => !i.hidden);

  const cancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => cancel, []);
  const lift = () => {
    cancel();
    if (!row.current || !shown.length) return;
    held.current = true;
    haptic("light");
    setFrom(row.current.getBoundingClientRect());
  };

  return (
    <>
      <div
        ref={row}
        className={clsx("select-none [-webkit-touch-callout:none]", from && "opacity-0", className)}
        onPointerDown={(e) => {
          held.current = false;
          if (e.pointerType === "mouse" || !shown.length) return;
          cancel();
          press.current = { x: e.clientX, y: e.clientY, timer: window.setTimeout(lift, HOLD_MS) };
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) cancel();
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => {
          // A phone's own menu for links ("Open in new tab"). With a mouse, the right button still gives the browser's.
          if ((e.nativeEvent as PointerEvent).pointerType === "touch" || isAndroid) e.preventDefault();
        }}
        onClickCapture={(e) => {
          if (!held.current) return;
          held.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {children}
      </div>
      {from && (
        <Lifted from={from} items={shown} label={label} onClose={() => setFrom(null)}>
          {children}
        </Lifted>
      )}
    </>
  );
}

function Lifted({ from, items, label, onClose, children }: { from: DOMRect; items: MenuItem[]; label: string; onClose: () => void; children: ReactNode }) {
  const isTop = useOverlayLayer(true);
  const menu = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const [place, setPlace] = useState<{ row: number; menu: number; above: boolean } | null>(null);
  const done = useRef<(() => void) | null>(null);

  // Settles back into the page, then does what was picked
  const close = (then?: () => void) => {
    if (leaving) return;
    done.current = then ?? null;
    setLeaving(true);
    window.setTimeout(() => {
      onClose();
      done.current?.();
    }, 160);
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  useBackToClose(true, () => closeRef.current());
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && isTop() && closeRef.current();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Under the row if there's room, or else above it; a row at the very bottom moves up to make some
  useLayoutEffect(() => {
    const height = menu.current?.offsetHeight ?? 0;
    const bottom = window.innerHeight - EDGE - 34;
    const below = from.bottom + 10;
    if (below + height <= bottom) return setPlace({ row: from.top, menu: below, above: false });
    if (from.top - 10 - height >= 60) return setPlace({ row: from.top, menu: from.top - 10 - height, above: true });
    setPlace({ row: bottom - height - 10 - from.height, menu: bottom - height, above: false });
  }, [from]);

  const open = !!place && !leaving;
  return createPortal(
    // A new touch, not the end of the hold that opened it
    <div className="fixed inset-0 z-50" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div data-backdrop aria-hidden="true" className={clsx("pointer-events-none absolute inset-0 bg-ink/30 backdrop-blur-md transition-opacity duration-200", open ? "opacity-100" : "opacity-0")} />
      <div
        aria-hidden="true"
        inert
        className="pointer-events-none absolute overflow-hidden rounded-card bg-white shadow-pop transition-[transform,top] duration-200 ease-out"
        style={{ left: from.left, width: from.width, height: from.height, top: leaving ? from.top : (place?.row ?? from.top), transform: open ? "scale(1.02)" : "scale(1)" }}
      >
        {children}
      </div>
      <div
        ref={menu}
        role="menu"
        aria-modal="true"
        aria-label={label}
        className={clsx(
          "absolute w-[250px] divide-y divide-line-soft overflow-hidden rounded-card bg-white/95 shadow-pop backdrop-blur-xl transition-[transform,opacity] duration-200 ease-out",
          place?.above ? "origin-bottom-left" : "origin-top-left",
          open ? "scale-100 opacity-100" : "scale-75 opacity-0",
        )}
        style={{ left: Math.min(from.left, window.innerWidth - 250 - EDGE), top: place?.menu ?? 0 }}
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => close(item.onSelect)}
              className={clsx("flex min-h-[46px] w-full items-center gap-3 px-4 text-left text-[16px] transition-colors active:bg-line-soft disabled:opacity-50", item.danger ? "text-bad" : "text-fg")}
            >
              <span className="flex-1">{item.label}</span>
              {Icon && <Icon className="h-5 w-5 flex-shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}
