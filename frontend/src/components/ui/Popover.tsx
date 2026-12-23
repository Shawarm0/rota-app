import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { appTabBarCover } from "../../lib/appBridge";

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  children: React.ReactNode;
  className?: string;
  align?: "start" | "end";
  // Make the pop-over as wide as its field, e.g. for lists of times or people
  matchWidth?: boolean;
  label?: string;
  role?: string;
  // Open beside the anchor instead of under it, e.g. from the sidebar
  side?: "bottom" | "right";
}

// A small panel anchored under a field or button. Rendered in a portal so a scrolling sheet can't clip it,
// and flipped above the anchor when there isn't room below.
export function Popover({ open, onClose, anchorRef, children, className, align = "start", matchWidth, label, role = "dialog", side = "bottom" }: PopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width?: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const place = () => {
      const anchor = anchorRef.current;
      const panel = panelRef.current;
      if (!anchor || !panel) return;
      const r = anchor.getBoundingClientRect();
      const ph = panel.offsetHeight;
      const pw = matchWidth ? Math.max(r.width, 220) : panel.offsetWidth;
      const vw = window.innerWidth;
      // Kept clear of the iPhone app's tab bar, which sits over the bottom of the page
      const vh = window.innerHeight - appTabBarCover();
      if (side === "right") {
        setPos({ top: Math.min(Math.max(8, r.bottom - ph), vh - ph - 8), left: Math.min(r.right + 10, vw - pw - 8) });
        return;
      }
      const below = vh - r.bottom;
      const top = below < ph + 12 && r.top > below ? Math.max(8, r.top - ph - 6) : Math.min(r.bottom + 6, vh - ph - 8);
      let left = align === "end" ? r.right - pw : r.left;
      left = Math.min(Math.max(8, left), vw - pw - 8);
      setPos({ top, left, width: matchWidth ? pw : undefined });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const ro = new ResizeObserver(place);
    if (panelRef.current) ro.observe(panelRef.current);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      ro.disconnect();
    };
  }, [open, anchorRef, align, matchWidth, side]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || anchorRef.current?.contains(t)) return;
      onClose();
    };
    // Capture phase on window, so Escape closes the pop-over and not the sheet it sits in
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        anchorRef.current?.focus?.();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;
  return createPortal(
    <div
      ref={panelRef}
      role={role}
      aria-label={label}
      style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: pos?.width }}
      className={clsx(
        "z-[70] rounded-xl border border-line bg-white shadow-pop",
        pos ? "animate-pop-in" : "invisible",
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}
