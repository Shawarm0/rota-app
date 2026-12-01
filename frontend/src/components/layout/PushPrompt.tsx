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

export function PushPrompt() {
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
