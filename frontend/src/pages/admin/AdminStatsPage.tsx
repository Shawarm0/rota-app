import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { ArrowDown, ArrowUp, Download, Layers, Smartphone } from "lucide-react";
import { TopBar } from "../../components/layout/TopBar";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card, CardHeader } from "../../components/ui/Card";
import { Segmented } from "../../components/ui/Segmented";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { compactFieldClass } from "../../components/ui/styles";
import { WeekChart } from "../../components/admin/WeekChart";
import { useAdminStats } from "../../hooks/useAdmin";
import { useBusinesses } from "../../hooks/useBusinesses";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { dayWords } from "../../lib/adminFormat";
import { METRICS, RANGES, amount, downloadBusinesses, downloadWeeks, extraRows, reachRows, weekLabel, type Range } from "../../lib/adminStats";
import type { AdminBusinessStats } from "../../api/admin.api";
import { PhoneAdminStats } from "../../phone/AdminMore";

// The business is in the address, so a business's own page can link to its numbers
export function useStatsPage() {
  const [params, setParams] = useSearchParams();
  const [range, setRange] = useState<Range>("12");
  const business = params.get("business") ?? "";
  const { data: businesses } = useBusinesses();
  const { data, isLoading, isError } = useAdminStats(Number(range), business || undefined);
  return {
    range,
    setRange,
    business,
    setBusiness: (id: string) => setParams(id ? { business: id } : {}, { replace: true }),
    businesses,
    businessName: businesses?.find((b) => b.id === business)?.name,
    data,
    isLoading,
    isError,
  };
}
export type StatsPage = ReturnType<typeof useStatsPage>;

export function AdminStatsPage() {
  const s = useStatsPage();
  return useIsDesktop() ? <StatsDesktop s={s} /> : <PhoneAdminStats s={s} />;
}

function StatsDesktop({ s }: { s: StatsPage }) {
  const { data } = s;
  return (
    <>
      <TopBar
        title="Statistics"
        subtitle={s.businessName ?? "Every business, week by week"}
        actions={
          <Button variant="secondary" disabled={!data} onClick={() => data && downloadWeeks(data.weeks, s.businessName)}>
            <Download className="h-4 w-4" /> Download
          </Button>
        }
      />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<Range> label="How far back" value={s.range} onChange={s.setRange} options={[...RANGES]} />
          {(s.businesses?.length ?? 0) > 1 && (
            <select aria-label="Business" value={s.business} onChange={(e) => s.setBusiness(e.target.value)} className={`${compactFieldClass} cursor-pointer`}>
              <option value="">All businesses</option>
              {s.businesses?.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
        </div>
        {s.isLoading ? (
          <ListSkeleton rows={5} />
        ) : s.isError || !data ? (
          <Card>
            <p className="text-sm text-bad">Couldn't load the statistics. Try again in a minute.</p>
          </Card>
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              {METRICS.map((m) => (
                <WeekChart key={m.id} metric={m.id} weeks={data.weeks} className="border border-line" />
              ))}
            </div>
            {!s.business && <BusinessTable businesses={data.businesses} />}
            <div className="grid items-start gap-4 md:grid-cols-2 md:gap-5">
              <Card padding={false} className="overflow-hidden">
                <CardHeader
                  title={<span className="flex items-center gap-2"><Layers className="h-4 w-4 text-fg-3" /> Extras</span>}
                  subtitle={s.business ? "On their plan, and whether they use it" : "How many businesses have each, and use it"}
                  divided
                />
                <ul className="divide-y divide-line-soft px-4 sm:px-5">
                  {extraRows(data.extras).map((x) => (
                    <li key={x.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                      <span>{x.label}</span>
                      <span className="tnum text-[13px] text-fg-3">{extraText(x, !!s.business)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card padding={false} className="overflow-hidden">
                <CardHeader
                  title={<span className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-fg-3" /> How people use it</span>}
                  subtitle={`Of ${amount(data.reach.people)} active ${data.reach.people === 1 ? "person" : "people"}`}
                  divided
                />
                <ul className="flex flex-col gap-3.5 p-4 sm:px-5">
                  {reachRows(data.reach).map((r) => (
                    <li key={r.label}>
                      <Share label={r.label} n={r.n} of={data.reach.people} />
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export function extraText(x: { on: number; using: number | null }, one: boolean) {
  if (one) return !x.on ? "Not on their plan" : x.using === null ? "On" : x.using ? "On, and used" : "On, not used yet";
  return `on for ${x.on}${x.using === null ? "" : ` · used by ${x.using}`}`;
}

// Part of a whole, as a thin bar
export function Share({ label, n, of }: { label: string; n: number; of: number }) {
  const pct = of ? Math.round((n / of) * 100) : 0;
  return (
    <>
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="tnum text-[13px] text-fg-3">
          {amount(n)} · {pct}%
        </span>
      </span>
      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line-soft" aria-hidden="true">
        <span className="block h-full rounded-full bg-iris" style={{ width: `${pct}%` }} />
      </span>
    </>
  );
}

type Column = { id: string; label: string; value: (b: AdminBusinessStats) => string | number; show: (b: AdminBusinessStats) => ReactNode };
const COLUMNS: Column[] = [
  { id: "used", label: "Used this week", value: (b) => (b.people ? b.usedThisWeek / b.people : 0), show: (b) => `${b.usedThisWeek} of ${b.people}` },
  { id: "shifts", label: "Shifts", value: (b) => b.shiftsThisWeek, show: (b) => amount(b.shiftsThisWeek) },
  { id: "hours", label: "Hours", value: (b) => b.hoursThisWeek, show: (b) => amount(b.hoursThisWeek, "h") },
  { id: "open", label: "Open shifts", value: (b) => b.openShifts, show: (b) => (b.openShifts ? <Link to={`/admin/waiting?show=shifts&business=${b.id}`} className="font-medium text-warn hover:underline">{b.openShifts}</Link> : 0) },
  { id: "until", label: "Rota until", value: (b) => b.scheduledUntil ?? "", show: (b) => (b.scheduledUntil ? weekLabel(b.scheduledUntil) : "–") },
  { id: "last", label: "Last used", value: (b) => b.lastUsed ?? "", show: (b) => (b.lastUsed ? dayWords(b.lastUsed) : "never") },
];

// Every business side by side; click a heading to sort by it
function BusinessTable({ businesses }: { businesses: AdminBusinessStats[] }) {
  const [sort, setSort] = useState<{ id: string; down: boolean }>({ id: "name", down: false });
  const column = COLUMNS.find((c) => c.id === sort.id);
  const key = (b: AdminBusinessStats) => (column ? column.value(b) : b.name.toLowerCase());
  const rows = [...businesses].sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.down ? -1 : 1);
  });
  const heading = (id: string, label: string) => {
    const on = sort.id === id;
    const Arrow = sort.down ? ArrowDown : ArrowUp;
    return (
      <th key={id} scope="col" aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined} className={clsx("whitespace-nowrap px-3 py-2 font-medium first:pl-5 last:pr-5", id === "name" ? "text-left" : "text-right")}>
        {/* Numbers start with the biggest, names with A */}
        <button type="button" onClick={() => setSort(on ? { id, down: !sort.down } : { id, down: id !== "name" })} className={clsx("inline-flex items-center gap-1 hover:text-fg", on && "text-fg")}>
          {label}
          {on && <Arrow className="h-3 w-3" />}
        </button>
      </th>
    );
  };
  return (
    <Card padding={false} className="overflow-hidden">
      <CardHeader
        title="Business by business"
        divided
        actions={
          <Button size="sm" variant="secondary" onClick={() => downloadBusinesses(rows)}>
            <Download className="h-4 w-4" /> Download
          </Button>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-line-soft bg-canvas text-[13px] text-fg-3">
            <tr>
              {heading("name", "Business")}
              {COLUMNS.map((c) => heading(c.id, c.label))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {rows.map((b) => (
              <tr key={b.id}>
                <td className="py-2.5 pl-5 pr-3">
                  <Link to={`/admin/businesses/${b.id}`} className="font-medium hover:underline">
                    {b.name}
                  </Link>
                  {b.pausedAt && <Badge variant="yellow" className="ml-2">Paused</Badge>}
                </td>
                {COLUMNS.map((c) => (
                  <td key={c.id} className="tnum whitespace-nowrap px-3 py-2.5 text-right text-fg-2 last:pr-5">
                    {c.show(b)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
