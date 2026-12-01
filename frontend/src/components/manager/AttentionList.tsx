import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeftRight, Check, Inbox, Sun, X } from "lucide-react";
import clsx from "clsx";
import { useShiftsToCover } from "../../hooks/useDashboard";
import { useCrossStoreRequests, useDecideCrossStoreRequest } from "../../hooks/useShifts";
import { useApproveHoliday, useHolidayRequests, useRejectHoliday } from "../../hooks/useHolidays";
import { Button } from "../ui/Button";
import { Spinner } from "../ui/Spinner";
import { EmptyState } from "../ui/EmptyState";

type Kind = "cover" | "holiday" | "store";

interface Item {
  id: string;
  kind: Kind;
  date: string;
  title: string;
  meta: string;
  onApprove?: () => void;
  onDecline?: () => void;
}

function shortDate(date: string) {
  const d = new Date(date);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === tomorrow.toDateString()) return "Tomorrow";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

const kindStyle: Record<Kind, { icon: typeof Sun; tile: string; tag: string; label: string }> = {
  cover: { icon: AlertCircle, tile: "bg-warn-soft text-warn", tag: "bg-warn-soft text-warn", label: "Cover needed" },
  holiday: { icon: Sun, tile: "bg-iris-soft text-iris", tag: "bg-iris-soft text-iris-ink", label: "Holiday" },
  store: { icon: ArrowLeftRight, tile: "bg-line-soft text-fg-2", tag: "bg-line-soft text-fg-2", label: "Other store" },
};

const tabs: { id: "all" | Kind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "cover", label: "Cover" },
  { id: "holiday", label: "Holidays" },
  { id: "store", label: "Other stores" },
];

interface AttentionListProps {
  // Show only the first few, with a link to the full list
  limit?: number;
}

// Everything waiting on a manager in one list: shifts needing cover, holiday requests and staff asked to
// work at another store. Approve and decline happen in place.
export function AttentionList({ limit }: AttentionListProps) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<"all" | Kind>("all");
  const { data: toCover, isLoading: coverLoading } = useShiftsToCover();
  const { data: crossStore } = useCrossStoreRequests(true);
  const { data: holidays, isLoading: holidaysLoading } = useHolidayRequests("PENDING");
  const decide = useDecideCrossStoreRequest();
  const approveHoliday = useApproveHoliday();
  const rejectHoliday = useRejectHoliday();

  const items = ((): Item[] => {
    const list: Item[] = [];
    for (const s of toCover ?? []) {
      const store = s.location ?? s.rota.location?.name;
      list.push({
        id: `cover-${s.id}`,
        kind: "cover",
        date: s.date,
        title: store ? `Open shift at ${store}` : "Open shift needs cover",
        meta: `${shortDate(s.date)} · ${s.startTime}–${s.endTime}`,
      });
    }
    for (const r of crossStore ?? []) {
      list.push({
        id: `store-${r.id}`,
        kind: "store",
        date: r.date,
        title: `${r.user.firstName} ${r.user.lastName}${r.store ? ` to ${r.store}` : ""}`,
        meta: `${shortDate(r.date)} · ${r.startTime}–${r.endTime}${r.requestedBy ? ` · ${r.requestedBy}` : ""}${r.draft ? " · draft" : ""}`,
        onApprove: () => decide.mutate({ id: r.id, approve: true }),
        onDecline: () => decide.mutate({ id: r.id, approve: false }),
      });
    }
    for (const h of holidays ?? []) {
      if (h.canDecide === false) continue;
      list.push({
        id: `holiday-${h.id}`,
        kind: "holiday",
        date: h.date,
        title: `${h.user?.firstName ?? ""} ${h.user?.lastName ?? ""}`.trim() || "Holiday request",
        meta: `${shortDate(h.date)}${h.reason ? ` · ${h.reason}` : ""}`,
        onApprove: () => approveHoliday.mutate(h.id),
        onDecline: () => rejectHoliday.mutate({ id: h.id }),
      });
    }
    return list.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  })();

  const counts = {
    all: items.length,
    cover: items.filter((i) => i.kind === "cover").length,
    holiday: items.filter((i) => i.kind === "holiday").length,
    store: items.filter((i) => i.kind === "store").length,
  };
  const filtered = tab === "all" ? items : items.filter((i) => i.kind === tab);
  const shown = limit ? filtered.slice(0, limit) : filtered;
  const loading = coverLoading || holidaysLoading;

  return (
    <div>
      <div role="tablist" className="flex gap-4 overflow-x-auto border-b border-line px-4 text-[13px] font-medium sm:px-5">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={clsx(
              "-mb-px whitespace-nowrap border-b-2 py-2 transition-colors",
              tab === t.id ? "border-fg text-fg" : "border-transparent text-fg-3 hover:text-fg",
            )}
          >
            {t.label} <span className="tnum text-fg-3">{counts[t.id]}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : shown.length === 0 ? (
        <EmptyState icon={Inbox} title="All caught up" description="Nothing is waiting for you right now." />
      ) : (
        <ul>
          {shown.map((item) => {
            const style = kindStyle[item.kind];
            const Icon = style.icon;
            return (
              <li key={item.id} className="flex flex-col gap-3 border-b border-line-soft px-4 py-3.5 last:border-b-0 sm:flex-row sm:items-center sm:px-5">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className={clsx("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[9px]", style.tile)}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">
                      {item.title}
                      <span className={clsx("ml-2 rounded-md px-1.5 py-px text-[11px] font-semibold align-middle sm:hidden", style.tag)}>{style.label}</span>
                    </p>
                    <p className="tnum truncate text-[13px] text-fg-3">{item.meta}</p>
                  </div>
                </div>
                {item.kind === "cover" ? (
                  <Button variant="secondary" size="sm" className="w-full sm:w-auto" onClick={() => navigate("/manager/shifts-to-cover")}>
                    Find cover
                  </Button>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-1.5">
                    <Button variant="secondary" size="sm" onClick={item.onDecline} aria-label="Decline" className="sm:w-8 sm:px-0">
                      <X className="h-4 w-4 hidden sm:block" />
                      <span className="sm:hidden">Decline</span>
                    </Button>
                    <Button variant="dark" size="sm" onClick={item.onApprove} aria-label="Approve" className="sm:w-8 sm:px-0">
                      <Check className="h-4 w-4 hidden sm:block" strokeWidth={2.4} />
                      <span className="sm:hidden">Approve</span>
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {limit && filtered.length > limit && (
        <Link to="/requests" className="block border-t border-line-soft py-3 text-center text-[13px] font-medium text-iris hover:text-iris-hover">
          View all {filtered.length}
        </Link>
      )}
    </div>
  );
}
