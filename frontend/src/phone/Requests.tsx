import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Check, ChevronRight, Inbox, X } from "lucide-react";
import clsx from "clsx";
import { PhonePage, BarButton, Group, Row, PhoneEmpty, PhoneLoading, BigButton, Pill } from "./ui";
import { SwipeRow } from "./SwipeRow";
import { useGoBack } from "./nav";
import { Avatar } from "../components/ui/Avatar";
import { StorePicker } from "../components/layout/StorePicker";
import { useAttentionItems, kindStyle, type AttentionItem } from "../components/manager/AttentionList";
import { usePermissions } from "../hooks/usePermissions";
import { useUsers } from "../hooks/useUsers";
import { STAFF_ROLES } from "../types";
import { term } from "../lib/terms";

type Filter = "all" | AttentionItem["kind"];
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "cover", label: "Cover" },
  { id: "holiday", label: "Holidays" },
  { id: "store", label: `Other ${term.stores}` },
];

// Where a request opens: its own page, or for an open shift, the page to find someone for it
const linkFor = (i: AttentionItem) => (i.kind === "cover" && i.shiftId ? `/manager/shifts-to-cover/${i.shiftId}` : `/requests/${i.id}`);

const decline = (i: AttentionItem) => (i.askDecline ? i.askDecline() : (i.onDecline?.(), Promise.resolve(true)));

// Everything waiting on a manager, as an inbox: swipe right to approve, left to decline, or tap one to
// see what approving it changes. Select picks several to decide together.
export function PhoneRequests() {
  const { isManager } = usePermissions();
  const { items, loading } = useAttentionItems("requests");
  const [filter, setFilter] = useState<Filter>("all");
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const shown = filter === "all" ? items : items.filter((i) => i.kind === filter);
  const decidable = shown.filter((i) => i.onApprove);
  const chosen = decidable.filter((i) => picked.has(i.id));
  useEffect(() => {
    if (!decidable.length) setSelecting(false);
  }, [decidable.length]);
  if (!isManager) return <Navigate to="/" replace />;

  const count = (f: Filter) => (f === "all" ? items.length : items.filter((i) => i.kind === f).length);
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const runAll = (approve: boolean) => {
    for (const i of chosen) (approve ? i.onApprove : i.onDecline)?.();
    setPicked(new Set());
    setSelecting(false);
  };

  return (
    <PhonePage
      title="Requests"
      subtitle={loading ? undefined : items.length ? `${items.length} waiting` : undefined}
      right={
        decidable.length > 1 && (
          <BarButton
            strong={selecting}
            onClick={() => {
              setSelecting(!selecting);
              setPicked(new Set());
            }}
          >
            {selecting ? "Done" : "Select"}
          </BarButton>
        )
      }
      header={
        <div className="flex flex-col gap-3">
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={clsx(
                  "flex h-8 flex-shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium transition-colors",
                  filter === f.id ? "bg-ink text-white" : "bg-white text-fg-2",
                )}
              >
                {f.label}
                <span className={clsx("tnum", filter === f.id ? "text-white/70" : "text-fg-3")}>{count(f.id)}</span>
              </button>
            ))}
          </div>
          <StorePicker screen="requests" className="self-start" />
        </div>
      }
      bottom={
        selecting ? (
          <>
            <BigButton tone="plain" disabled={!chosen.length} onClick={() => runAll(false)}>
              Decline{chosen.length ? ` ${chosen.length}` : ""}
            </BigButton>
            <BigButton tone="dark" disabled={!chosen.length} onClick={() => runAll(true)}>
              Approve{chosen.length ? ` ${chosen.length}` : ""}
            </BigButton>
          </>
        ) : undefined
      }
    >
      {loading ? (
        <PhoneLoading rows={4} />
      ) : !shown.length ? (
        <PhoneEmpty icon={Inbox} title="All caught up">
          Nothing is waiting for you right now.
        </PhoneEmpty>
      ) : (
        <>
          <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">
            {shown.map((item) =>
              selecting ? (
                <SelectRow key={item.id} item={item} checked={picked.has(item.id)} onToggle={() => toggle(item.id)} />
              ) : (
                <SwipeRow
                  key={item.id}
                  leading={item.onApprove ? { label: "Approve", icon: Check, tone: "ok", onAction: item.onApprove } : undefined}
                  trailing={item.onApprove ? { label: "Decline", icon: X, tone: "bad", onAction: () => void decline(item) } : undefined}
                >
                  <ItemRow item={item} />
                </SwipeRow>
              ),
            )}
          </div>
          {decidable.length > 0 && !selecting && <p className="px-4 pt-2 text-[13px] text-fg-3">Swipe right to approve, left to decline.</p>}
        </>
      )}
    </PhonePage>
  );
}

function ItemBody({ item }: { item: AttentionItem }) {
  const style = kindStyle[item.kind];
  const Icon = style.icon;
  return (
    <>
      <span className={clsx("flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[10px]", style.tile)}>
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold">{item.title}</span>
        <span className="tnum block truncate text-[13px] text-fg-3">{item.meta}</span>
        {item.impact && <span className={clsx("tnum mt-0.5 block text-[13px]", item.impactTone === "warn" ? "text-warn-ink" : "text-fg-3")}>{item.impact}</span>}
      </span>
    </>
  );
}

function ItemRow({ item }: { item: AttentionItem }) {
  return (
    <Link to={linkFor(item)} className="flex items-center gap-3 bg-white px-4 py-3 active:bg-line-soft">
      <ItemBody item={item} />
      <ChevronRight className="h-[18px] w-[18px] flex-shrink-0 text-fg-3/70" strokeWidth={2.2} />
    </Link>
  );
}

function SelectRow({ item, checked, onToggle }: { item: AttentionItem; checked: boolean; onToggle: () => void }) {
  const can = !!item.onApprove;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={!can}
      onClick={onToggle}
      className={clsx("flex w-full items-center gap-3 bg-white px-4 py-3 text-left", can ? "active:bg-line-soft" : "opacity-50")}
    >
      <span
        className={clsx(
          "flex h-[22px] w-[22px] flex-shrink-0 items-center justify-center rounded-full border-2 transition-colors",
          checked ? "border-iris bg-iris text-white" : "border-line-strong",
        )}
        aria-hidden="true"
      >
        {checked && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
      </span>
      <ItemBody item={item} />
    </button>
  );
}

// One request: who and when, what approving it changes, and Approve or Decline at the bottom
export function PhoneRequest() {
  const { id } = useParams();
  // Back to the list, or to it when the page was opened from a link
  const goBack = useGoBack("/requests");
  const { items, loading } = useAttentionItems("requests");
  const { data: staff } = useUsers(STAFF_ROLES);
  const item = items.find((i) => i.id === id);
  const back = { to: "/requests", label: "Requests" };

  if (loading) {
    return (
      <PhonePage title="Request" large={false} back={back}>
        <PhoneLoading rows={3} />
      </PhonePage>
    );
  }
  if (!item) {
    return (
      <PhonePage title="Request" large={false} back={back}>
        <PhoneEmpty icon={Inbox} title="Already decided">
          This request has been dealt with, or it's for a {term.store} you're not looking at.
        </PhoneEmpty>
      </PhonePage>
    );
  }

  const style = kindStyle[item.kind];
  const person = item.userId ? staff?.find((u) => u.id === item.userId) : undefined;
  const label = item.kind === "holiday" ? "Holiday request" : item.kind === "store" ? `Work at another ${term.store}` : "Open shift";
  const decide = async (approve: boolean) => {
    if (approve) item.onApprove?.();
    else if (!(await decline(item))) return;
    goBack();
  };

  return (
    <PhonePage
      title={label}
      large={false}
      back={back}
      bottom={
        item.onApprove ? (
          <>
            <BigButton tone="plain" onClick={() => decide(false)}>
              Decline
            </BigButton>
            <BigButton tone="dark" onClick={() => decide(true)}>
              Approve
            </BigButton>
          </>
        ) : undefined
      }
    >
      <div className="flex items-center gap-3 px-1 pb-5">
        {person ? (
          <Avatar userId={person.id} firstName={person.firstName} lastName={person.lastName} size="lg" className="!h-14 !w-14 text-lg" />
        ) : (
          <span className={clsx("flex h-14 w-14 items-center justify-center rounded-[14px]", style.tile)}>
            <style.icon className="h-6 w-6" />
          </span>
        )}
        <span className="min-w-0">
          <span className="block text-[22px] font-bold leading-7 tracking-[-0.01em]">{item.title}</span>
          <span className="tnum block text-[15px] text-fg-3">{item.meta}</span>
        </span>
      </div>

      {item.impact && (
        <Group header="If you approve" footer={item.details?.length ? "They'll show in Shifts to cover." : undefined}>
          <p className={clsx("tnum px-4 py-3 text-[15px]", item.impactTone === "warn" ? "text-warn-ink" : "text-fg-2")}>{item.impact}</p>
          {item.details?.map((d) => <Row key={d} title={d} value={<Pill tone="warn">Opens up</Pill>} />)}
        </Group>
      )}
      {!!item.othersOff?.length && (
        <Group header="Also off then">
          {item.othersOff.map((n) => (
            <Row key={n} title={n} />
          ))}
        </Group>
      )}
      {person && (
        <Group>
          <Row title={`See ${person.firstName}'s page`} to={`/manager/employees/${person.id}`} />
        </Group>
      )}
      {!item.onApprove && item.kind !== "cover" && (
        <p className="px-4 text-[13px] text-fg-3">This {term.store} is open in another tab, so it's decided there.</p>
      )}
    </PhonePage>
  );
}
