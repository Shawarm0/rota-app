import { create } from "zustand";
import { CheckCircle, XCircle, AlertCircle, X } from "lucide-react";
import clsx from "clsx";
import { haptic } from "../../lib/appBridge";

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Toast {
  id: string;
  message: string;
  type: "success" | "error" | "info";
  action?: ToastAction;
}

interface ToastOptions {
  // e.g. { label: "Undo", onClick: restore }
  action?: ToastAction;
  duration?: number;
}

interface ToastState {
  toasts: Toast[];
  addToast: (message: string, type: Toast["type"], options?: ToastOptions) => void;
  removeToast: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  addToast: (message, type, options) => {
    const id = Math.random().toString(36).slice(2);
    set((s) => ({ toasts: [...s.toasts, { id, message, type, action: options?.action }] }));
    setTimeout(
      () => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      },
      options?.duration ?? (options?.action ? 7000 : 4000),
    );
  },
  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function toast(message: string, type: Toast["type"] = "info", options?: ToastOptions) {
  // In the iPhone app, done and failed are felt as well as seen
  if (type === "success") haptic("success");
  else if (type === "error") haptic("error");
  useToastStore.getState().addToast(message, type, options);
}

const icons = {
  success: CheckCircle,
  error: XCircle,
  info: AlertCircle,
};

const iconColors = {
  success: "text-ok-bright",
  error: "text-[#f97066]",
  info: "text-iris-light",
};

function ToastItem({ toast: t, onRemove }: { toast: Toast; onRemove: () => void }) {
  const Icon = icons[t.type];
  return (
    <div
      role={t.type === "error" ? "alert" : "status"}
      className="flex items-center gap-3 rounded-xl bg-ink px-4 py-3 text-white shadow-pop animate-sheet-in"
    >
      <Icon className={clsx("h-[18px] w-[18px] flex-shrink-0", iconColors[t.type])} />
      <p className="text-sm font-medium flex-1">{t.message}</p>
      {t.action && (
        <button
          onClick={() => {
            t.action!.onClick();
            onRemove();
          }}
          className="rounded-md px-2 py-1 text-sm font-semibold text-iris-light hover:bg-white/10 hover:text-white"
        >
          {t.action.label}
        </button>
      )}
      <button onClick={onRemove} aria-label="Dismiss" className="rounded-md p-1 text-sidebar-fg hover:bg-white/10 hover:text-white">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const removeToast = useToastStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-3 ios:top-[calc(env(safe-area-inset-top)+6px)] inset-x-3 z-[100] flex flex-col gap-2 sm:inset-x-auto sm:top-4 sm:right-4 sm:w-[360px]">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onRemove={() => removeToast(t.id)} />
      ))}
    </div>
  );
}
