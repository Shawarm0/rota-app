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
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />
        {title && (
          <div className="flex items-start justify-between gap-3 px-[22px] pt-4 pb-3 sm:pt-5">
            <div className="min-w-0">
              <h2 className="text-[17px] leading-6 font-semibold text-fg">{title}</h2>
              {description && <p className="text-[13px] text-fg-3 mt-0.5">{description}</p>}
            </div>
            <button
              onClick={requestClose}
              aria-label="Close"
              className="-mr-1.5 rounded-lg p-1.5 text-fg-3 hover:bg-line-soft hover:text-fg transition-colors"
            >
              <X className="h-[18px] w-[18px]" />
            </button>
          </div>
        )}
        <div
          className={clsx(
            "overflow-y-auto overflow-x-hidden px-[22px]",
            footer ? "pb-5" : "pb-[22px]",
            !title && "pt-[22px]",
            isPanel && "sm:flex-1",
          )}
        >
          {children}
        </div>
        {footer && (
          <div className="flex flex-shrink-0 items-center gap-2 border-t border-line bg-white px-[22px] pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
