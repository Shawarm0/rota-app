import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, BarChart3, Download, FileText } from "lucide-react";
import clsx from "clsx";
import { TopBar } from "../../components/layout/TopBar";
import { Card } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { EmptyState } from "../../components/ui/EmptyState";
import { Segmented } from "../../components/ui/Segmented";
import { DateField } from "../../components/ui/DatePicker";
import { Menu } from "../../components/ui/Menu";
import { CardSkeleton, StatSkeleton } from "../../components/ui/Skeleton";
import { toast } from "../../components/ui/Toast";
import { PersonLink } from "../../components/people/PersonLink";
import { useOverlays } from "../../lib/overlays";
import { StorePicker } from "../../components/layout/StorePicker";
import { useStoreView } from "../../hooks/useStoreView";
import * as dashboardApi from "../../api/dashboard.api";
import type { HoursReportRow } from "../../api/dashboard.api";
import { addDays, daysInclusive, formatRange, fromDateString, getMonday, toDateString } from "../../lib/dateUtils";
import { usePermissions } from "../../hooks/usePermissions";
import { useLocations } from "../../hooks/useLocations";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { Select } from "../../components/ui/Select";

type Range = "this-week" | "last-week" | "this-month" | "last-month" | "custom";
type SortKey = "name" | "totalShifts" | "rotaHours" | "extraHours" | "totalHours";
const PERIODS: { value: Range; label: string }[] = [
  { value: "this-week", label: "This week" },
  { value: "last-week", label: "Last week" },
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "custom", label: "Custom" },
];

// The dates for a quick range
function rangeFor(r: Range, now = new Date()): { from: string; to: string } | null {
  const monday = getMonday(now);
  switch (r) {
    case "this-week":
      return { from: toDateString(monday), to: toDateString(addDays(monday, 6)) };
    case "last-week":
      return { from: toDateString(addDays(monday, -7)), to: toDateString(addDays(monday, -1)) };
    case "this-month":
      return { from: toDateString(new Date(now.getFullYear(), now.getMonth(), 1)), to: toDateString(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
    case "last-month":
      return { from: toDateString(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: toDateString(new Date(now.getFullYear(), now.getMonth(), 0)) };
    default:
      return null;
  }
}

// The same length of time just before, for comparison; whole months compare with the month before
function previousPeriod(from: string, to: string, r: Range) {
  if (r === "this-month" || r === "last-month") {
    const a = fromDateString(from);
    return { from: toDateString(new Date(a.getFullYear(), a.getMonth() - 1, 1)), to: toDateString(new Date(a.getFullYear(), a.getMonth(), 0)) };
  }
  const len = daysInclusive(from, to);
  const prevTo = addDays(fromDateString(from), -1);
  return { from: toDateString(addDays(prevTo, -(len - 1))), to: toDateString(prevTo) };
}

const round = (n: number) => Math.round(n * 100) / 100;

export function ReportsPage() {
  const isDesktop = useIsDesktop();
  // A row opens that person: their week, holidays and contact details
  const openPerson = useOverlays((o) => o.openPerson);
  const [range, setRange] = useState<Range>("this-month");
  const [custom, setCustom] = useState(() => rangeFor("this-month")!);
  // From search ("hours nov"): ?from=&to= opens on those dates
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const f = params.get("from");
    const t = params.get("to");
    if (!f || !t) return;
    if (/^\d{4}-\d{2}-\d{2}$/.test(f) && /^\d{4}-\d{2}-\d{2}$/.test(t) && f <= t) {
      const named = (["this-week", "last-week", "this-month", "last-month"] as const).find((r) => {
        const x = rangeFor(r);
        return x?.from === f && x.to === t;
      });
      if (named) setRange(named);
      else {
        setCustom({ from: f, to: t });
        setRange("custom");
      }
    }
    setParams({}, { replace: true });
  }, [params, setParams]);
  const { from, to } = range === "custom" ? custom : rangeFor(range)!;
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "totalHours", dir: -1 });
  // Store managers start on their own store; the owner starts on every store
  const { homeStore } = usePermissions();
  const { data: locations } = useLocations();
  const { storeId: sharedStore, multi, storeParam, splitByStore, label } = useStoreView("reports");

  // The screen's store; one store's managers report on their own store. With some stores open in
  // other tabs, "all stores" here means the ones left.
  const storeId = storeParam ?? sharedStore ?? (multi ? "" : (homeStore?.id ?? ""));
  const store = splitByStore ? { id: storeId, name: label } : locations?.find((l) => l.id === storeId);

  // Matches the server's limit of a year per report
  const validRange = !!from && !!to && from <= to && daysInclusive(from, to) <= 367;
  const prev = validRange ? previousPeriod(from, to, range) : null;
  const { data: report, isLoading } = useQuery({
    queryKey: ["hoursReport", from, to, storeId],
    queryFn: () => dashboardApi.getHoursReport(from, to, storeId),
    enabled: validRange,
  });
  const { data: before } = useQuery({
    queryKey: ["hoursReport", prev?.from, prev?.to, storeId],
    queryFn: () => dashboardApi.getHoursReport(prev!.from, prev!.to, storeId),
    enabled: !!prev,
  });

  // Rounded after adding, so floating-point sums don't show as 7.250000001
  const total = (rows: HoursReportRow[] | undefined, key: Exclude<SortKey, "name">) => round((rows ?? []).reduce((s, r) => s + r[key], 0));
  const rows = useMemo(() => {
    const list = [...(report ?? [])];
    list.sort((a, b) => (sort.key === "name" ? a.name.localeCompare(b.name) : a[sort.key] - b[sort.key]) * sort.dir);
    return list;
  }, [report, sort]);
  const maxHours = Math.max(1, ...rows.map((r) => r.totalHours));

  const exportMenu = (
    <Menu
      label="Export"
      buttonLabel={
        <>
          <Download className="h-4 w-4" /> {exportingPdf ? "Preparing…" : "Export"}
        </>
      }
      disabled={!validRange || exportingPdf}
      items={[
        {
          label: "Download PDF",
          icon: FileText,
          onSelect: () => {
            setExportingPdf(true);
            dashboardApi
              .exportPDF(from, to, store)
              .catch(() => toast("Couldn't create the PDF", "error"))
              .finally(() => setExportingPdf(false));
          },
        },
        { label: "Download CSV (spreadsheet)", icon: Download, onSelect: () => dashboardApi.exportCSV(from, to, store).catch(() => toast("Couldn't export the CSV", "error")) },
      ]}
    />
  );

  const stats: { label: string; key: Exclude<SortKey, "name">; suffix: string; tone?: string }[] = [
    { label: "Total hours", key: "totalHours", suffix: "h" },
    { label: "Rota hours", key: "rotaHours", suffix: "h" },
    { label: "Additional hours", key: "extraHours", suffix: "h", tone: "text-ok" },
    { label: "Shifts", key: "totalShifts", suffix: "" },
  ];

  const header = (key: SortKey, label: string, align: "left" | "right" = "right") => {
    const activeSort = sort.key === key;
    return (
      <th className={clsx("px-5 py-2.5 font-medium", align === "right" && "text-right")} aria-sort={activeSort ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
        <button
          type="button"
          onClick={() => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "name" ? 1 : -1 }))}
          className={clsx("inline-flex items-center gap-1 hover:text-fg", activeSort && "text-fg")}
        >
          {label}
          {activeSort && (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
        </button>
      </th>
    );
  };

  // Rota and additional hours as one bar, scaled to the busiest person
  const bar = (row: HoursReportRow) => (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-line-soft" aria-hidden="true">
      <span className="bg-iris" style={{ width: `${(row.rotaHours / maxHours) * 100}%` }} />
      {row.extraHours > 0 && <span className="ml-px bg-ok-bright" style={{ width: `${(row.extraHours / maxHours) * 100}%` }} />}
    </div>
  );

  return (
    <>
      <TopBar title="Reports" subtitle={`Hours by employee · ${store ? store.name : `All ${term.stores}`}`} actions={exportMenu} />
      <div className="flex max-w-[1200px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        <Card className="!py-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="mb-1.5 text-[13px] font-medium text-fg-2">Period</div>
              {/* Phones: a menu, since five choices don't fit across */}
              {isDesktop ? (
              <div className="-mx-1 overflow-x-auto px-1">
                <Segmented
                  label="Period"
                  value={range}
                  onChange={(r) => {
                    if (r === "custom") setCustom({ from, to });
                    setRange(r);
                  }}
                  options={PERIODS}
                />
              </div>
              ) : (
                <Select
                  id="reportPeriod"
                  aria-label="Period"
                  value={range}
                  onChange={(e) => {
                    const r = e.target.value as Range;
                    if (r === "custom") setCustom({ from, to });
                    setRange(r);
                  }}
                  options={PERIODS}
                />
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-fg-2 max-lg:hidden">&nbsp;</span>
              <StorePicker screen="reports" className="self-start" />
            </div>
          </div>
          {range === "custom" ? (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-[440px]">
              <DateField label="From" value={custom.from} onChange={(d) => setCustom((c) => ({ ...c, from: d }))} />
              <DateField label="To" value={custom.to} min={custom.from} onChange={(d) => setCustom((c) => ({ ...c, to: d }))} />
            </div>
          ) : (
            <p className="tnum mt-2 text-[13px] text-fg-3">
              {formatRange(from, to)} {fromDateString(to).getFullYear()}
              {prev && ` · compared with ${formatRange(prev.from, prev.to)}`}
            </p>
          )}
        </Card>

        {!validRange ? (
          <p className="px-1 text-sm text-fg-3">Choose a start date on or before the end date, up to a year apart.</p>
        ) : isLoading ? (
          <>
            <StatSkeleton />
            <CardSkeleton rows={6} />
          </>
        ) : report ? (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stats.map((st) => {
                const now = total(report, st.key);
                const then = before ? total(before, st.key) : null;
                const delta = then === null ? null : round(now - then);
                return (
                  <div key={st.label} className="rounded-card border border-line bg-white px-4 py-3.5 shadow-card">
                    <div className="text-[13px] font-medium text-fg-2">{st.label}</div>
                    <div className={clsx("tnum mt-1 text-2xl font-semibold tracking-[-0.02em]", st.tone)}>
                      {st.key === "extraHours" && now ? "+" : ""}
                      {now}
                      {st.suffix}
                    </div>
                    {delta !== null && (
                      <div className={clsx("tnum mt-0.5 text-[12px]", delta > 0 ? "text-ok" : delta < 0 ? "text-bad" : "text-fg-3")}>
                        {delta === 0 ? "Same as before" : `${delta > 0 ? "▲" : "▼"} ${Math.abs(delta)}${st.suffix} vs previous`}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <Card padding={false} className="overflow-hidden">
              {rows.length === 0 ? (
                <EmptyState icon={BarChart3} title="No hours in this period" description={`Try a different period or ${term.store}.`} />
              ) : (
                <>
                  {/* Phones: a list with a bar each */}
                  <ul className="divide-y divide-line-soft sm:hidden">
                    {rows.map((row) => (
                      <li key={row.id} className="flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-canvas" onClick={() => openPerson(row.id)}>
                        <Avatar userId={row.id} firstName={row.name.split(" ")[0]} lastName={row.name.split(" ").slice(-1)[0]} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <PersonLink userId={row.id} className="truncate text-sm font-medium">
                              {row.name}
                            </PersonLink>
                            <span className="tnum text-[15px] font-semibold">{row.totalHours}h</span>
                          </div>
                          <div className="mt-1.5">{bar(row)}</div>
                          <div className="tnum mt-1 text-[12px] text-fg-3">
                            {row.totalShifts} shifts · {row.rotaHours}h rota{row.extraHours ? ` · +${row.extraHours}h` : ""}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {/* Larger screens: a sortable table with a bar chart column */}
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="tnum w-full text-sm">
                      <thead>
                        <tr className="border-b border-line bg-gray-50 text-left text-xs text-fg-3">
                          {header("name", "Employee", "left")}
                          <th className="w-[28%] px-5 py-2.5 font-medium">
                            <span className="inline-flex items-center gap-3">
                              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-iris" />Rota</span>
                              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-ok-bright" />Additional</span>
                            </span>
                          </th>
                          {header("totalShifts", "Shifts")}
                          {header("rotaHours", "Rota hours")}
                          {header("extraHours", "Additional")}
                          {header("totalHours", "Total")}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => (
                          <tr key={row.id} className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-gray-50" onClick={() => openPerson(row.id)} title={`Open ${row.name}`}>
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-2.5">
                                <Avatar userId={row.id} firstName={row.name.split(" ")[0]} lastName={row.name.split(" ").slice(-1)[0]} size="sm" />
                                <div className="min-w-0">
                                  <PersonLink userId={row.id} className="block font-medium">
                                    {row.name}
                                  </PersonLink>
                                  {/* Hours at each store, for people who split their time */}
                                  {row.stores.length > 1 && <div className="text-xs text-fg-3">{row.stores.map((st) => `${st.store} ${st.hours}h`).join(" · ")}</div>}
                                </div>
                              </div>
                            </td>
                            <td className="px-5 py-3">{bar(row)}</td>
                            <td className="px-5 py-3 text-right text-fg-2">{row.totalShifts}</td>
                            <td className="px-5 py-3 text-right text-fg-2">{row.rotaHours}h</td>
                            <td className="px-5 py-3 text-right">{row.extraHours ? <span className="font-medium text-ok">+{row.extraHours}h</span> : <span className="text-fg-3">—</span>}</td>
                            <td className="px-5 py-3 text-right font-semibold">{row.totalHours}h</td>
                          </tr>
                        ))}
                      </tbody>
                      {rows.length > 1 && (
                        <tfoot>
                          <tr className="border-t border-line-strong bg-gray-50 font-semibold">
                            <td className="px-5 py-3">Total</td>
                            <td />
                            <td className="px-5 py-3 text-right">{total(report, "totalShifts")}</td>
                            <td className="px-5 py-3 text-right">{total(report, "rotaHours")}h</td>
                            <td className="px-5 py-3 text-right text-ok">{total(report, "extraHours") ? `+${total(report, "extraHours")}h` : "—"}</td>
                            <td className="px-5 py-3 text-right">{total(report, "totalHours")}h</td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </>
              )}
            </Card>
          </>
        ) : null}
      </div>
    </>
  );
}
