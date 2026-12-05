import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { useAuthStore } from "../../stores/authStore";
import { endSignInAs, signedInAs } from "../../lib/signInAs";
import { roleLabel } from "../../lib/navigation";

// Always on screen in a tab a system admin opened with "Sign in as", so it's never mistaken for their own account
export function SignedInAsBanner() {
  const user = useAuthStore((s) => s.user);
  const [, tick] = useState(0);
  // Keeps the time left current
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!signedInAs || !user) return null;
  const left = Math.max(0, new Date(signedInAs.expiresAt).getTime() - Date.now());
  const leftText = left > 3_600_000 ? `${Math.floor(left / 3_600_000)}h ${Math.floor((left % 3_600_000) / 60_000)}m left` : `${Math.ceil(left / 60_000)}m left`;
  return (
    <div
      role="status"
      className="fixed left-1/2 z-[90] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-3 rounded-full bg-fg py-1.5 pl-4 pr-1.5 text-[13px] text-canvas shadow-pop bottom-[calc(env(safe-area-inset-bottom)+84px)] md:bottom-5"
    >
      <span className="min-w-0 truncate">
        Signed in as <strong>{user.firstName} {user.lastName}</strong>
        <span className="hidden sm:inline"> · {roleLabel(user.role, !!user.isAssistantManager)} · {leftText}</span>
      </span>
      <button
        type="button"
        onClick={endSignInAs}
        className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-full bg-canvas px-3 py-1 font-medium text-fg hover:opacity-90"
      >
        <LogOut className="h-3.5 w-3.5" /> Back to admin
      </button>
    </div>
  );
}
