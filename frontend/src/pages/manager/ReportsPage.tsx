import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { TopBar } from "../../components/layout/TopBar";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Spinner } from "../../components/ui/Spinner";
import * as dashboardApi from "../../api/dashboard.api";
import { toDateString } from "../../lib/dateUtils";
import { BarChart3, Download, FileText } from "lucide-react";
import { Avatar } from "../../components/ui/Avatar";
import { EmptyState } from "../../components/ui/EmptyState";
import { toast } from "../../components/ui/Toast";
import { Select } from "../../components/ui/Select";
import { usePermissions } from "../../hooks/usePermissions";
import { useLocations } from "../../hooks/useLocations";

export function ReportsPage() {
  const now = new Date();
  // Defaults to the current month
  const [from, setFrom] = useState(toDateString(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(toDateString(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  const [exportingPdf, setExportingPdf] = useState(false);
  // Store managers start on their own store; the owner starts on every store
  const { homeStore } = usePermissions();
  const { data: locations } = useLocations();
  const [storeFilter, setStoreFilter] = useState<string | null>(null);
  const storeId = storeFilter ?? homeStore?.id ?? "";
  const store = locations?.find((l) => l.id === storeId);

  // Matches the server's limit of a year per report
  const validRange = !!from && !!to && from <= to && new Date(to).getTime() - new Date(from).getTime() <= 366 * 86_400_000;
  const { data: report, isLoading } = useQuery({
    queryKey: ["hoursReport", from, to, storeId],
    queryFn: () => dashboardApi.getHoursReport(from, to, storeId),
    enabled: validRange,
  });
  // Rounded to 2dp after adding, so floating-point sums don't show as 7.250000001
  const sum = (key: "totalShifts" | "rotaHours" | "extraHours" | "totalHours") =>
    Math.round((report ?? []).reduce((s, r) => s + r[key], 0) * 100) / 100;

  const exportActions = (
    <>
      <Button
        variant="secondary"
        disabled={!validRange}
        onClick={() => dashboardApi.exportCSV(from, to, store).catch(() => toast("Couldn't export the CSV", "error"))}
      >
        <Download className="h-4 w-4" /> CSV
      </Button>
      <Button
        disabled={!validRange}
        loading={exportingPdf}
        onClick={() => {
          setExportingPdf(true);
          dashboardApi
            .exportPDF(from, to, store)
            .catch(() => toast("Couldn't create the PDF", "error"))
            .finally(() => setExportingPdf(false));
        }}
      >
        {!exportingPdf && <FileText className="h-4 w-4" />} Export PDF
      </Button>
    </>
  );

  const stats = [
    { label: "Total hours", value: `${sum("totalHours")}h` },
    { label: "Rota hours", value: `${sum("rotaHours")}h` },
    { label: "Additional hours", value: sum("extraHours") ? `+${sum("extraHours")}h` : "0h", tone: "text-ok" },
    { label: "Shifts", value: String(sum("totalShifts")) },
  ];

  return (
    <>
      <TopBar title="Reports" subtitle={`Hours by employee${store ? ` · ${store.name}` : ""}`} actions={exportActions} />
      <div className="flex max-w-[1200px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        <Card className="!py-4">
          <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
            <Input id="from" label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input id="to" label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            {locations && locations.length > 1 && (
              <div className="col-span-2 sm:col-span-1 sm:min-w-[200px]">
                <Select
                  id="reportStore"
                  label="Store"
                  value={storeId}
                  onChange={(e) => setStoreFilter(e.target.value)}
                  options={[{ value: "", label: "All stores" }, ...locations.map((l) => ({ value: l.id, label: l.name }))]}
                />
              </div>
            )}
          </div>
        </Card>

        {!validRange ? (
          <p className="px-1 text-sm text-fg-3">Choose a start date on or before the end date, up to a year apart.</p>
        ) : isLoading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : report ? (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stats.map((st) => (
                <div key={st.label} className="rounded-card border border-line bg-white px-4 py-3.5 shadow-card">
                  <div className="text-[13px] font-medium text-fg-2">{st.label}</div>
                  <div className={`tnum mt-1 text-2xl font-semibold tracking-[-0.02em] ${st.tone ?? ""}`}>{st.value}</div>
                </div>
              ))}
            </div>

            <Card padding={false} className="overflow-hidden">
              {report.length === 0 ? (
                <EmptyState icon={BarChart3} title="No hours in this period" description="Try a different date range or store." />
              ) : (
                <>
                  {/* Phones: a list */}
                  <ul className="divide-y divide-line-soft sm:hidden">
                    {report.map((row) => (
                      <li key={row.id} className="flex items-center gap-3 px-4 py-3">
                        <Avatar firstName={row.name.split(" ")[0]} lastName={row.name.split(" ").slice(-1)[0]} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{row.name}</div>
                          <div className="tnum text-[13px] text-fg-3">
                            {row.totalShifts} shifts · {row.rotaHours}h rota{row.extraHours ? ` · +${row.extraHours}h` : ""}
                          </div>
                        </div>
                        <div className="tnum text-[15px] font-semibold">{row.totalHours}h</div>
                      </li>
                    ))}
                  </ul>
                  {/* Larger screens: a table */}
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="tnum w-full text-sm">
                      <thead>
                        <tr className="border-b border-line bg-gray-50 text-left text-xs text-fg-3">
                          <th className="px-5 py-2.5 font-medium">Employee</th>
                          <th className="px-5 py-2.5 text-right font-medium">Shifts</th>
                          <th className="px-5 py-2.5 text-right font-medium">Rota hours</th>
                          <th className="px-5 py-2.5 text-right font-medium">Additional</th>
                          <th className="px-5 py-2.5 text-right font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.map((row) => (
                          <tr key={row.id} className="border-b border-line-soft last:border-0 hover:bg-gray-50">
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-2.5">
                                <Avatar firstName={row.name.split(" ")[0]} lastName={row.name.split(" ").slice(-1)[0]} size="sm" />
                                <div>
                                  <div className="font-medium">{row.name}</div>
                                  {/* Hours at each store, for people who split their time */}
                                  {row.stores.length > 1 && (
                                    <div className="text-xs text-fg-3">{row.stores.map((st) => `${st.store} ${st.hours}h`).join(" · ")}</div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-5 py-3 text-right text-fg-2">{row.totalShifts}</td>
                            <td className="px-5 py-3 text-right text-fg-2">{row.rotaHours}h</td>
                            <td className="px-5 py-3 text-right">{row.extraHours ? <span className="font-medium text-ok">+{row.extraHours}h</span> : <span className="text-fg-3">—</span>}</td>
                            <td className="px-5 py-3 text-right font-semibold">{row.totalHours}h</td>
                          </tr>
                        ))}
                      </tbody>
                      {report.length > 1 && (
                        <tfoot>
                          <tr className="border-t border-line-strong bg-gray-50 font-semibold">
                            <td className="px-5 py-3">Total</td>
                            <td className="px-5 py-3 text-right">{sum("totalShifts")}</td>
                            <td className="px-5 py-3 text-right">{sum("rotaHours")}h</td>
                            <td className="px-5 py-3 text-right text-ok">{sum("extraHours") ? `+${sum("extraHours")}h` : "—"}</td>
                            <td className="px-5 py-3 text-right">{sum("totalHours")}h</td>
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
