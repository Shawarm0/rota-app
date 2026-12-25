import { Link } from "react-router-dom";
import { CalendarDays, LogIn } from "lucide-react";
import { TopBar } from "../../components/layout/TopBar";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Segmented } from "../../components/ui/Segmented";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { compactFieldClass } from "../../components/ui/styles";
import { utcDay, useWaiting, type Waiting, type WaitingTab } from "../../components/admin/useWaiting";
import { whenText } from "../../lib/adminFormat";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneAdminWaiting } from "../../phone/AdminWaiting";

// Holidays to decide, shifts no one's on and rotas not published yet, in every business
export function AdminWaitingPage() {
  const w = useWaiting();
  return useIsDesktop() ? <WaitingDesktop w={w} /> : <PhoneAdminWaiting w={w} />;
}

const BusinessLink = ({ b }: { b: { id: string; name: string } | null }) =>
  b ? (
    <Link to={`/admin/businesses/${b.id}`} className="hover:underline">
      {b.name}
    </Link>
  ) : null;

const row = "flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5";

function WaitingDesktop({ w }: { w: Waiting }) {
  const empty = { holidays: "No holidays waiting.", shifts: "Every shift has someone on it.", rotas: "No draft rotas." }[w.tab];
  return (
    <>
      <TopBar title="Waiting" subtitle="Things in every business that still need someone" />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:px-8 md:pt-0">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<WaitingTab>
            label="Show"
            value={w.tab}
            onChange={w.setTab}
            options={[
              { value: "holidays", label: `Holidays ${w.holidays.length}` },
              { value: "shifts", label: `Open shifts ${w.shifts.length}` },
              { value: "rotas", label: `Draft rotas ${w.rotas.length}` },
            ]}
          />
          {(w.businesses?.length ?? 0) > 1 && (
            <select aria-label="Business" value={w.business} onChange={(e) => w.setBusiness(e.target.value)} className={`${compactFieldClass} cursor-pointer`}>
              <option value="">All businesses</option>
              {w.businesses?.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
        </div>
        <Card padding={false} className="overflow-hidden">
          {w.isLoading ? (
            <ListSkeleton rows={5} />
          ) : !w[w.tab].length ? (
            <p className="px-5 py-5 text-sm text-fg-3">{empty}</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {w.tab === "holidays" &&
                w.holidays.map((h) => (
                  <li key={h.key} className={row}>
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar userId={h.person.id} firstName={h.person.firstName} lastName={h.person.lastName} />
                      <div className="min-w-0">
                        <p className="text-sm">
                          <Link to={`/admin/people/${h.person.id}`} className="font-medium hover:underline">
                            {h.person.firstName} {h.person.lastName}
                          </Link>
                          {" · "}
                          {utcDay(h.start)}
                          {h.days > 1 && ` to ${utcDay(h.end)} (${h.days} days)`}
                        </p>
                        <p className="truncate text-[13px] text-fg-3">
                          <BusinessLink b={h.person.business} />
                          {h.person.location && ` · ${h.person.location.name}`} · asked {whenText(h.askedAt)}
                          {h.reason && ` · “${h.reason}”`}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="secondary" disabled={w.busy} onClick={() => w.decline(h)}>Decline</Button>
                      <Button size="sm" variant="dark" disabled={w.busy} onClick={() => w.approve(h)}>Approve</Button>
                    </div>
                  </li>
                ))}
              {w.tab === "shifts" &&
                w.shifts.map((s) => (
                  <li key={s.id} className={row}>
                    <div className="min-w-0">
                      <p className="tnum text-sm font-medium">
                        {utcDay(s.date)} · {s.startTime} – {s.endTime}
                      </p>
                      <p className="text-[13px] text-fg-3">
                        <BusinessLink b={s.rota.business} />
                        {(s.location ?? s.rota.location?.name) && ` · ${s.location ?? s.rota.location?.name}`}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" disabled={w.busy} onClick={() => w.askCover(s)}>Ask staff to cover it</Button>
                  </li>
                ))}
              {w.tab === "rotas" &&
                w.rotas.map((r) => {
                  const owner = w.ownerOf(r.business.id);
                  return (
                    <li key={r.id} className={row}>
                      <div className="flex min-w-0 items-center gap-3">
                        <CalendarDays className="h-4 w-4 flex-shrink-0 text-fg-3" />
                        <div className="min-w-0">
                          <p className="tnum text-sm font-medium">
                            {r.location?.name ?? `No ${term.store}`} · {utcDay(r.startDate, false)} – {utcDay(r.endDate, false)}
                          </p>
                          <p className="text-[13px] text-fg-3">
                            <BusinessLink b={r.business} /> · {r._count.shifts} {r._count.shifts === 1 ? "shift" : "shifts"} · last changed {whenText(r.updatedAt)}
                          </p>
                        </div>
                      </div>
                      {owner && (
                        <Button size="sm" variant="secondary" onClick={() => w.openAsOwner(r.business.id)}>
                          <LogIn className="h-4 w-4" /> Open as {owner.firstName}
                        </Button>
                      )}
                    </li>
                  );
                })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
