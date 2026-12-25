import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Info, TriangleAlert, X } from "lucide-react";
import clsx from "clsx";
import { getBanners, type TopBanner } from "../../api/auth.api";
import { dateText } from "../../lib/billing";
import { momentText } from "../../lib/dateUtils";

const SEEN = "bannersClosed";
const closedBanners = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? "[]");
  } catch {
    return [];
  }
};

export function BannerStrip({ tone, children, onClose }: { tone: "info" | "warn"; children: ReactNode; onClose?: () => void }) {
  const Icon = tone === "warn" ? TriangleAlert : Info;
  return (
    <div role="status" className={clsx("flex items-start gap-2.5 px-4 py-2.5 text-[14px] leading-5 md:px-8 md:text-[13px]", tone === "warn" ? "bg-warn-soft text-warn-ink" : "bg-iris-soft text-iris-ink")}>
      <Icon className="mt-0.5 h-4 w-4 flex-shrink-0" />
      <span className="min-w-0 flex-1 font-medium">{children}</span>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Close this message" className="-my-1.5 -mr-2 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg opacity-70 hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function wordsFor(b: TopBanner) {
  if (b.kind === "closing" && b.at) {
    const started = new Date(b.at) <= new Date();
    const back = b.until ? `, and opens again ${momentText(b.until)}` : "";
    return started ? `Rota is closed to everyone but admins${back}.` : `Rota is closing for a while ${momentText(b.at)}${back}.`;
  }
  if (b.kind === "trial" && b.at) return `Your Rota trial ends on ${dateText(b.at)}. Get in touch to carry on using it.`;
  return b.message;
}

// Messages from the system admin, across the top of every page until they're read or taken down
export function TopBanners() {
  const { data } = useQuery({ queryKey: ["banners"], queryFn: getBanners, refetchInterval: 120_000, staleTime: 60_000 });
  const [closed, setClosed] = useState(closedBanners);
  const shown = (data ?? []).filter((b) => !closed.includes(b.id));
  if (!shown.length) return null;
  const close = (id: string) => {
    const next = [...closed, id].slice(-50);
    setClosed(next);
    try {
      localStorage.setItem(SEEN, JSON.stringify(next));
    } catch {
      // Closed for now, then
    }
  };
  return (
    // On an iPhone it starts under the clock; the page's own top bar then tucks up behind it by the same amount
    <div className="relative z-40 mb-[calc(env(safe-area-inset-top)*-1)] divide-y divide-line/60 pt-[env(safe-area-inset-top)] md:mb-0 md:pt-0">
      {shown.map((b) => (
        <BannerStrip key={b.id} tone={b.tone} onClose={b.kind === "message" ? () => close(b.id) : undefined}>
          {wordsFor(b)}
        </BannerStrip>
      ))}
    </div>
  );
}
