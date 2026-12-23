import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useOverlayLayer } from "../components/ui/Modal";
import { confirmAction } from "../lib/confirm";

interface PhoneSheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  // Top left (Cancel by default) and top right (Save, Next)
  left?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  // Something's been filled in: closing asks before throwing it away
  dirty?: boolean;
  label?: string;
}

// A sheet that rises over the whole screen with Cancel and Save across its top, as iPhone apps use
// for making or changing one thing. Dragging the top down closes it.
export function PhoneSheet({ open, onClose, title, left, right, children, dirty, label }: PhoneSheetProps) {
  const isTop = useOverlayLayer(open);
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; id: number; dy: number } | null>(null);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  const requestClose = async () => {
    if (dirtyRef.current) {
      const discard = await confirmAction({ title: "Discard your changes?", body: "What you've entered here won't be saved.", confirmLabel: "Discard", cancelLabel: "Keep editing" });
      if (!discard) return;
    }
    onClose();
  };
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && isTop() && closeRef.current();
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const setY = (y: number, animate: boolean) => {
    const el = sheet.current;
    if (!el) return;
    el.style.transition = animate ? "transform 240ms cubic-bezier(.2,.8,.2,1)" : "none";
    el.style.transform = y > 0 ? `translate3d(0,${y}px,0)` : "";
  };

  return createPortal(
    <div className="fixed inset-0 z-50 bg-ink/40" onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label={label ?? (typeof title === "string" ? title : undefined)}
        className="absolute inset-x-0 bottom-0 top-[calc(env(safe-area-inset-top)+10px)] flex flex-col overflow-hidden rounded-t-[14px] bg-canvas shadow-pop animate-sheet-up"
      >
        {/* The top: drag it down to close */}
        <div
          className="flex-shrink-0 [touch-action:none]"
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button,a")) return;
            drag.current = { y: e.clientY, id: e.pointerId, dy: 0 };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId) return;
            d.dy = Math.max(0, e.clientY - d.y);
            setY(d.dy, false);
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (!d || d.id !== e.pointerId) return;
            setY(0, true);
            if (d.dy > 120) requestClose();
          }}
        >
          <div className="mx-auto mt-1.5 h-[5px] w-9 rounded-full bg-line-strong" aria-hidden="true" />
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-4">
            <div className="flex min-h-11 items-center justify-start">
              {left ?? (
                <button type="button" onClick={requestClose} className="flex h-11 items-center text-[17px] text-iris">
                  Cancel
                </button>
              )}
            </div>
            <h2 className="max-w-[55vw] truncate text-center text-[17px] font-semibold">{title}</h2>
            <div className="flex min-h-11 items-center justify-end">{right}</div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-2">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
