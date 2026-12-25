import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { BrandMark } from "./BrandMark";
import { getOpen } from "../../api/auth.api";
import { useClosed } from "../../lib/closed";
import { momentText } from "../../lib/dateUtils";
import { useAuthStore } from "../../stores/authStore";

// Instead of the app while the system admin has it closed. It comes back by itself.
export function ClosedPage() {
  const message = useClosed((s) => s.message);
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);
  const { data } = useQuery({ queryKey: ["open"], queryFn: getOpen, enabled: !!message, refetchInterval: 20_000, staleTime: 0, gcTime: 0 });
  useEffect(() => {
    if (message && data?.open) window.location.reload();
  }, [message, data?.open]);
  if (!message || !signedIn) return null;
  return (
    <div role="alertdialog" aria-label="Rota is closed" className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-canvas px-6 text-center">
      <BrandMark className="h-12 w-12" />
      <h1 className="mt-5 text-[24px] font-semibold tracking-[-0.02em]">Rota is closed for a moment</h1>
      <p className="mt-2 max-w-sm text-[15px] text-fg-2">{message}</p>
      {data?.until && <p className="mt-1 text-[15px] text-fg-3">Back at {momentText(data.until)}.</p>}
      <p className="mt-6 text-[13px] text-fg-3">This page opens by itself when it's ready.</p>
      <button
        type="button"
        onClick={() => {
          logout();
          window.location.href = "/login";
        }}
        className="mt-2 text-[13px] font-medium text-iris"
      >
        Sign in as someone else
      </button>
    </div>
  );
}
