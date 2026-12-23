import type React from "react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import clsx from "clsx";
import { confirmAction } from "../../lib/confirm";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  // Small line under the title, e.g. who and when a shift is for
  description?: string;
  children: React.ReactNode;
  className?: string;
  // dialog: centred card. panel: docked to the right edge on desktop, for editing beside a grid.
  // Both open as a bottom sheet on phones.
  variant?: "dialog" | "panel";
  // Actions pinned under the scrolling body, so Save stays in reach on long forms and phones.
  // A submit button here can reach its form with form="the-form-id".
  footer?: React.ReactNode;
  // Wider dialog, e.g. for a calendar beside a form
  size?: "md" | "lg" | "xl";
  // Something's been filled in: closing by Esc, the backdrop or × asks before throwing it away
  dirty?: boolean;
}

// Open dialogs, newest last: Esc only closes the top one (a confirm over an edit panel, say)
const openStack: symbol[] = [];

// Joins that stack while open, for other overlays (the phone's sheets) that close on Esc; says whether it's on top
export function useOverlayLayer(open: boolean) {
  const me = useRef(Symbol("overlay"));
  useEffect(() => {
    if (!open) return;
    const id = me.current;
    openStack.push(id);
    return () => {
      const i = openStack.lastIndexOf(id);
      if (i >= 0) openStack.splice(i, 1);
    };
  }, [open]);
  return () => openStack[openStack.length - 1] === me.current;
}

export function Modal({ open, onClose, title, description, children, className, variant = "dialog", footer, size = "md", dirty }: ModalProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; id: number; dy: number } | null>(null);
  const me = useRef(Symbol("modal"));
  useEffect(() => {
    if (!open) return;
    const id = me.current;
    openStack.push(id);
    return () => {
      const i = openStack.lastIndexOf(id);
      if (i >= 0) openStack.splice(i, 1);
    };
  }, [open]);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const requestClose = async () => {
    if (dirtyRef.current) {
      const discard = await confirmAction({
        title: "Discard your changes?",
        body: "What you've entered here won't be saved.",
        confirmLabel: "Discard",
        cancelLabel: "Keep editing",
      });
      if (!discard) return;
    }
    onClose();
  };
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape" && openStack[openStack.length - 1] === me.current) closeRef.current();
    }
    if (open) {
      document.addEventListener("keydown", handleEsc);
      return () => document.removeEventListener("keydown", handleEsc);
    }
  }, [open]);

  if (!open) return null;

  const isPanel = variant === "panel";

  // On phones the dialog is a sheet: dragging its top down closes it, as the phone's own sheets do
  const setY = (y: number, animate: boolean) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.transition = animate ? "transform 240ms cubic-bezier(.2,.8,.2,1)" : "none";
    el.style.transform = y > 0 ? `translate3d(0,${y}px,0)` : "";
  };
  const dragHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (window.innerWidth >= 640 || (e.target as HTMLElement).closest("button,a,input,select,textarea")) return;
      drag.current = { y: e.clientY, id: e.pointerId, dy: 0 };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      d.dy = Math.max(0, e.clientY - d.y);
      setY(d.dy, false);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      drag.current = null;
      if (!d || d.id !== e.pointerId) return;
      setY(0, true);
      if (d.dy > 100) requestClose();
    },
  };

  return createPortal(
    <div
      ref={overlayRef}
      className={clsx(
        "fixed inset-0 z-50 flex bg-ink/40 backdrop-blur-[2px]",
        "items-end justify-center sm:p-4",
        isPanel ? "sm:items-stretch sm:justify-end sm:p-3" : "sm:items-center",
      )}
      onMouseDown={(e) => {
        if (e.target === overlayRef.current) requestClose();
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={clsx(
          "relative flex w-full flex-col bg-white shadow-pop overflow-hidden",
          "max-h-[92dvh] rounded-t-sheet animate-sheet-in",
          isPanel
            ? "sm:h-full sm:max-h-none sm:w-[420px] sm:rounded-card sm:border sm:border-line sm:animate-panel-in"
            : clsx(size === "xl" ? "sm:max-w-[880px]" : size === "lg" ? "sm:max-w-[640px]" : "sm:max-w-[480px]", "sm:rounded-card sm:border sm:border-line sm:animate-pop-in"),
          className,
        )}
      >
        <div {...dragHandlers} className="flex-shrink-0 max-sm:[touch-action:none]">
        <div className="mx-auto mt-1.5 h-[5px] w-9 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />
        {title && (
          <div className="flex items-start justify-between gap-3 px-[22px] pt-4 pb-3 max-sm:px-4 max-sm:pt-3 sm:pt-5">
            <div className="min-w-0">
              <h2 className="text-[17px] leading-6 font-semibold text-fg">{title}</h2>
              {description && <p className="text-[13px] text-fg-3 mt-0.5">{description}</p>}
            </div>
            <button
              onClick={requestClose}
              aria-label="Close"
              // On phones a round grey close, as iPhone sheets have
              className="-mr-1.5 rounded-lg p-1.5 text-fg-3 transition-colors hover:bg-line-soft hover:text-fg max-sm:-mr-1 max-sm:-mt-0.5 max-sm:rounded-full max-sm:bg-line-soft max-sm:p-[7px] max-sm:text-fg-2"
            >
              <X className="h-[18px] w-[18px] max-sm:h-4 max-sm:w-4" strokeWidth={2.4} />
            </button>
          </div>
        )}
        </div>
        <div
          className={clsx(
            "overflow-y-auto overflow-x-hidden px-[22px] max-sm:px-4",
            footer ? "pb-5" : "pb-[22px]",
            !title && "pt-[22px]",
            isPanel && "sm:flex-1",
          )}
        >
          {children}
        </div>
        {footer && (
          // On phones its buttons are the phone's big ones, sharing the width (globals.css)
          <div className="modal-footer flex flex-shrink-0 items-center gap-2 border-t border-line bg-white px-[22px] pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] max-sm:gap-2.5 max-sm:px-4 max-sm:pt-3">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
