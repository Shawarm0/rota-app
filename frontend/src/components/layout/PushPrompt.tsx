import { useState } from "react";
import { Bell, X } from "lucide-react";
import { Button } from "../ui/Button";
import { usePushNotifications } from "../../hooks/usePushNotifications";

const DISMISS_KEY = "pushPromptDismissed";

function wasDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === "true";
  } catch {
    return false;
  }
}

export function PushPrompt({ phone }: { phone?: boolean }) {
  const { state, busy, enable } = usePushNotifications();
  const [dismissed, setDismissed] = useState(wasDismissed);

  if (dismissed || (state !== "disabled" && state !== "needs-install")) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "true");
    } catch {
      // ignore
    }
    setDismissed(true);
  };

  // On phones: a card under Home's title, like the rows around it, rather than a dark bar above the page
  if (phone)
    return (
      <div className="mx-4 mb-1 mt-1 flex items-start gap-3 rounded-card bg-white py-3 pl-4 pr-1.5">
        <span className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-iris-soft text-iris">
          <Bell className="h-4 w-4" strokeWidth={2.1} />
        </span>
        <div className="min-w-0 flex-1 py-0.5">
          <p className="text-[15px] font-semibold leading-5 text-fg">Get notified</p>
          <p className="mt-0.5 text-[13px] leading-[18px] text-fg-3">
            {state === "disabled" ? (
              "When your rota is published or a shift needs cover."
            ) : (
              <>
                Tap <span className="font-medium text-fg-2">Share</span>, then <span className="font-medium text-fg-2">Add to Home Screen</span>, and open Rota from there.
              </>
            )}
          </p>
          {state === "disabled" && (
            <button type="button" onClick={enable} disabled={busy} className="mt-1.5 text-[15px] font-semibold text-iris disabled:opacity-50">
              {busy ? "Turning on…" : "Turn on"}
            </button>
          )}
        </div>
        <button type="button" onClick={dismiss} className="flex h-11 w-11 flex-shrink-0 items-center justify-center text-fg-3" aria-label="Dismiss">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-line-soft">
            <X className="h-3.5 w-3.5" strokeWidth={2.6} />
          </span>
        </button>
      </div>
    );

  return (
    <div className="mx-4 mt-3 flex items-start gap-3 rounded-card bg-ink px-4 py-3 text-[13px] text-white shadow-card md:mx-8 md:mt-6 md:items-center">
      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-iris/30 text-iris-light">
        <Bell className="h-4 w-4" />
      </span>
      <div className="flex-1">
        {state === "disabled" ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="flex-1 min-w-[200px]">Get notified when your rota is published or a shift needs cover.</span>
            <Button size="sm" loading={busy} onClick={enable}>
              Turn on
            </Button>
          </div>
        ) : (
          <span>
            To get notifications, tap <span className="font-semibold">Share</span> then{" "}
            <span className="font-semibold">Add to Home Screen</span>, and open the app from there.
          </span>
        )}
      </div>
      <button onClick={dismiss} className="rounded-md p-1 text-sidebar-fg hover:bg-white/10 hover:text-white" aria-label="Dismiss">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
