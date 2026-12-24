import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Plus } from "lucide-react";
import clsx from "clsx";
import { AdditionalShiftModal } from "../../components/shifts/AdditionalShiftModal";
import { TopBar } from "../../components/layout/TopBar";
import { StorePicker } from "../../components/layout/StorePicker";
import { useStoreView } from "../../hooks/useStoreView";
import { shiftStore } from "../../components/calendar/calendarUtils";
import { Card, CardHeader } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Avatar } from "../../components/ui/Avatar";
import { CardSkeleton, ListSkeleton, Skeleton, StatSkeleton } from "../../components/ui/Skeleton";
import { AttentionList, useAttentionItems } from "../../components/manager/AttentionList";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { TodayTimeline } from "../../components/manager/TodayTimeline";
import { WeekHoursChart } from "../../components/manager/WeekHoursChart";
import { buttonClass } from "../../components/ui/styles";
import { useDashboard, useEmployeeSummaries } from "../../hooks/useDashboard";
import { useCrossStoreRequests } from "../../hooks/useShifts";
import { useRotas } from "../../hooks/useRotas";
import { useFeatures } from "../../hooks/useFeatures";
import { usePermissions } from "../../hooks/usePermissions";
import { useAuthStore } from "../../stores/authStore";
import * as shiftApi from "../../api/shift.api";
import { addDays, formatRange, formatShortDate, getMonday, toDateString } from "../../lib/dateUtils";
import { describeActivity, formatActivityDate, formatActivityTime } from "../../lib/activity";
import { formatDuration, formatHours, greeting, shiftHours, toHours } from "../../lib/time";
import { term } from "../../lib/terms";

function activityDot(action: string) {
  const lower = action.toLowerCase();
  if (lower.includes("delete") || lower.includes("reject")) return "bg-[#f04438]";
  if (lower.includes("approv")) return "bg-ok-bright";
  if (lower === "request_cover") return "bg-warn-line";
  return "bg-iris";
}

// A number at a glance that opens the screen behind it
function StatTile({ label, children, className, to }: { label: string; children: React.ReactNode; className?: string; to: string }) {
  return (
    <Link
      to={to}
      className={clsx(
        "group block rounded-card border border-line bg-white px-4 py-4 shadow-card transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-[0_4px_14px_-6px_rgb(15_17_21/0.18)] sm:px-[18px]",
        className,
      )}
    >
      <div className="flex items-center justify-between text-[13px] font-medium text-fg-2">
        {label}
        <ArrowRight className="h-3.5 w-3.5 text-fg-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
      </div>
      {children}
    </Link>
  );
}

export function ManagerDashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data: crossStore } = useCrossStoreRequests(true);
  const { homeStore, canEditStoreId, canEditStore } = usePermissions();
  const { has } = useFeatures();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const { data: draftRotas } = useRotas("DRAFT");
  const [showAddShift, setShowAddShift] = useState(false);

  // The store chosen in the sidebar (home store to start with)
  const { storeId, store, multi, label: storeLabel, storeParam, inScope, inScopeName } = useStoreView("home");
  // One store's managers keep seeing only their store, as before
  const selectedStore = storeId ?? (multi ? "" : (homeStore?.id ?? ""));
  const { data: dashboard, isLoading } = useDashboard(true, storeParam ?? (selectedStore || undefined));
  const storeName = store?.name ?? (multi ? undefined : homeStore?.name);

  const now = new Date();
  const monday = getMonday(now);
  const weekFrom = toDateString(monday);
  const weekTo = toDateString(addDays(monday, 6));
  const todayKey = toDateString(now);

  // Hours are counted at the store each shift was worked, so the server does the store filtering
  // (with some stores open in other tabs, it gets the ones left)
  const { data: summaries } = useEmployeeSummaries(weekFrom, storeParam ?? selectedStore);
  const { data: allWeekShifts, isLoading: shiftsLoading } = useQuery({
    queryKey: ["allShifts", weekFrom, weekTo, storeName ?? ""],
    queryFn: () => shiftApi.getAllShifts(weekFrom, weekTo, storeName),
  });
  // Only the stores in view, also when just one is left besides those open in other tabs
  const weekShifts = allWeekShifts?.filter((s) => inScopeName(shiftStore(s)));
  // The attention tile counts what the list below shows for the stores in view
  const [attnCounts, setAttnCounts] = useState<{ cover: number; holiday: number; store: number } | null>(null);

  const todayShifts = (weekShifts ?? []).filter((s) => toDateString(new Date(s.date)) === todayKey);
  const nowH = now.getHours() + now.getMinutes() / 60;
  const onNow = todayShifts.filter((s) => {
    const start = toHours(s.startTime);
    return s.user && start <= nowH && nowH < start + shiftHours(s.startTime, s.endTime);
  });
  const todayPeople = new Set(todayShifts.filter((s) => s.userId).map((s) => s.userId)).size;
  const todayHours = todayShifts.filter((s) => s.userId).reduce((sum, s) => sum + shiftHours(s.startTime, s.endTime), 0);

  // Summed before rounding so the total matches the real hours
  const rotaHours = (summaries ?? []).reduce((s, e) => s + e.totalHours, 0);
  const extraHours = (summaries ?? []).reduce((s, e) => s + e.additionalHours, 0);
  const labourTotal = rotaHours + extraHours;

  const cover = attnCounts?.cover ?? dashboard?.shiftsNeedingCover ?? 0;
  const holidays = attnCounts?.holiday ?? dashboard?.pendingHolidays ?? 0;
  const otherStores = attnCounts?.store ?? crossStore?.length ?? 0;
  const attention = cover + holidays + otherStores;

  const nextRota = (draftRotas ?? [])
    .filter((r) => canEditStoreId(r.locationId) && inScope(r.locationId))
    .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())[0];

  const dateLine = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const activity = (dashboard?.recentActivity ?? []).slice(0, 6);

  return (
    <>
      <TopBar
        home
        eyebrow={`${dateLine} · ${storeLabel}`}
        title={`${greeting(now)}, ${user?.firstName ?? ""}`}
        actions={
          <>
            <StorePicker screen="home" />
            <Button variant="secondary" onClick={() => setShowAddShift(true)}>
              <Plus className="h-4 w-4" /> Additional shift
            </Button>
            {/* Phones reach the rota from its tab and the Next rota card */}
            <span className="hidden lg:block">
              <Link to="/manager/rota-builder" className={buttonClass("primary")}>
                Open rota builder <ArrowRight className="h-4 w-4" />
              </Link>
            </span>
          </>
        }
      />

      <div className="flex max-w-[1400px] flex-col gap-5 px-4 pb-10 pt-3 md:px-8 md:pt-0">
        {isLoading ? (
          <>
            <StatSkeleton />
            <CardSkeleton rows={5} />
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-3.5">
              <StatTile label="On shift now" to={`/calendar?view=day&date=${todayKey}`}>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="tnum text-[28px] font-semibold leading-[34px] tracking-[-0.03em] sm:text-[30px]">{onNow.length}</span>
                  <span className="text-[13px] text-fg-3">of {todayPeople} today</span>
                </div>
                <div className="mt-3 flex h-[26px]">
                  {onNow.slice(0, 5).map((s, i) => (
                    <Avatar key={s.id} userId={s.user?.id} firstName={s.user?.firstName} lastName={s.user?.lastName} size="xs" className={clsx("!h-[26px] !w-[26px] ring-2 ring-white", i > 0 && "-ml-1.5")} />
                  ))}
                </div>
              </StatTile>

              <StatTile label="Needs your attention" to="/requests">
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="tnum text-[28px] font-semibold leading-[34px] tracking-[-0.03em] sm:text-[30px]">{attention}</span>
                  <span className="text-[13px] text-fg-3">{attention === 1 ? "item" : "items"}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-medium">
                  {cover > 0 && <span className="rounded-md bg-warn-soft px-1.5 py-0.5 text-warn">{cover} cover</span>}
                  {holidays > 0 && <span className="rounded-md bg-iris-soft px-1.5 py-0.5 text-iris-ink">{holidays} {holidays === 1 ? "holiday" : "holidays"}</span>}
                  {otherStores > 0 && <span className="rounded-md bg-line-soft px-1.5 py-0.5 text-fg-2">{otherStores} other {otherStores === 1 ? term.store : term.stores}</span>}
                  {attention === 0 && <span className="text-fg-3">All caught up</span>}
                </div>
              </StatTile>

              <StatTile label="Labour this week" to={has("REPORTS") ? "/manager/reports" : "/calendar?view=week"}>
                <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5">
                  <span className="tnum text-[28px] font-semibold leading-[34px] tracking-[-0.03em] sm:text-[30px]">{formatHours(labourTotal)}</span>
                  {extraHours > 0 && <span className="tnum text-[13px] font-medium text-ok">+{formatHours(extraHours)} additional</span>}
                </div>
                <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-line-soft" aria-hidden="true">
                  {labourTotal > 0 && (
                    <>
                      <span className="bg-iris" style={{ width: `${(rotaHours / labourTotal) * 100}%` }} />
                      {extraHours > 0 && <span className="ml-0.5 bg-ok-bright" style={{ width: `${(extraHours / labourTotal) * 100}%` }} />}
                    </>
                  )}
                </div>
              </StatTile>

              <Link to="/manager/rota-builder" className="block rounded-card bg-ink px-4 py-4 text-white transition-colors hover:bg-ink-2 sm:px-[18px]">
                <div className="flex items-center justify-between text-[13px] font-medium text-[#b4b9c3]">
                  <span>Next rota</span>
                  {nextRota && <span className="rounded-full bg-warn-light/15 px-2 text-xs text-warn-light">Draft</span>}
                </div>
                {nextRota ? (
                  <>
                    <div className="tnum mt-2 text-[20px] font-semibold leading-[34px] tracking-[-0.02em] sm:text-[22px]">
                      {formatRange(nextRota.startDate, nextRota.endDate)}
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[13px] text-[#b4b9c3]">
                      <span className="hidden truncate sm:inline">{nextRota.name || nextRota.location?.name || `All ${term.stores}`}</span>
                      <span className="flex-shrink-0 font-medium text-white">Continue →</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mt-2 text-[17px] font-semibold leading-[34px]">No draft rota</div>
                    <div className="mt-2.5 text-[13px] font-medium text-white">Start the next one →</div>
                  </>
                )}
              </Link>
            </div>

            {/* Desktop: two independent columns. Phones: one column with approvals first. */}
            <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(340px,1fr)] lg:items-start">
              <div className="contents lg:flex lg:flex-col lg:gap-5">
              <Card padding={false} className="order-2">
                <CardHeader
                  title={`Today${storeName ? ` at ${storeName}` : ""}`}
                  subtitle={`${todayPeople} ${todayPeople === 1 ? "person" : "people"} · ${formatDuration(todayHours)}`}
                  actions={
                    <div className="hidden gap-3.5 text-xs text-fg-2 sm:flex">
                      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-iris" />Assigned</span>
                      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-ok" />Additional</span>
                      <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-line" />Finished</span>
                    </div>
                  }
                />
                {shiftsLoading ? <ListSkeleton rows={4} /> : <TodayTimeline
                    shifts={todayShifts}
                    now={now}
                    onOpen={(s) => navigate(`/calendar?view=day&date=${s.date.slice(0, 10)}${canEditStore(s.location ?? s.rota?.location?.name) ? `&edit=${s.id}` : ""}`)}
                  />}
              </Card>

              <Card padding={false} className="order-3">
                <CardHeader
                  title="Labour this week"
                  subtitle={`${formatShortDate(monday)} – ${formatShortDate(addDays(monday, 6))}`}
                  actions={has("REPORTS") && <Link to="/manager/reports" className="text-[13px] font-medium text-iris hover:text-iris-hover">Hours by employee →</Link>}
                />
                {shiftsLoading ? <div className="p-5"><Skeleton className="h-40 w-full" /></div> : <WeekHoursChart shifts={weekShifts ?? []} weekStart={monday} onOpenDay={(d) => navigate(`/calendar?view=day&date=${d}`)} />}
              </Card>

              </div>
              <div className="contents lg:flex lg:flex-col lg:gap-5">
              {/* Phones: the tile above counts them and opens Requests */}
              {isDesktop ? (
                <Card padding={false} className="order-1 overflow-hidden">
                  <CardHeader title="Needs your attention" className="pb-2" />
                  <AttentionList screen="home" limit={5} onCounts={setAttnCounts} />
                </Card>
              ) : (
                <AttentionCounts onCounts={setAttnCounts} />
              )}

              <Card padding={false} className="order-4">
                <CardHeader title="Recent activity" />
                {activity.length === 0 ? (
                  <p className="px-5 pb-5 text-[13px] text-fg-3">Nothing has happened yet this week.</p>
                ) : (
                  <ul className="px-4 pb-2 sm:px-5">
                    {activity.map((log) => {
                      const { summary, detail } = describeActivity(log);
                      return (
                        <li key={log.id} className="flex gap-2.5 py-2.5 text-[13px] leading-[18px] text-fg-2">
                          <span className={clsx("mt-[5px] h-2 w-2 flex-shrink-0 rounded-full", activityDot(log.action))} />
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-fg">{log.user.firstName} {log.user.lastName}</span> {summary}
                            {detail && <div className="tnum text-fg-3">{detail}</div>}
                          </div>
                          <span className="tnum flex-shrink-0 text-fg-3">
                            {formatActivityDate(log.createdAt) === "Today" ? formatActivityTime(log.createdAt) : formatActivityDate(log.createdAt)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
              </div>
            </div>
          </>
        )}
      </div>

      <AdditionalShiftModal open={showAddShift} onClose={() => setShowAddShift(false)} />
    </>
  );
}

// The attention tile's counts for the stores in view, without the list (phones)
function AttentionCounts({ onCounts }: { onCounts: (c: { cover: number; holiday: number; store: number }) => void }) {
  const { items } = useAttentionItems("home");
  const cover = items.filter((i) => i.kind === "cover").length;
  const holiday = items.filter((i) => i.kind === "holiday").length;
  const store = items.filter((i) => i.kind === "store").length;
  useEffect(() => onCounts({ cover, holiday, store }), [cover, holiday, store, onCounts]);
  return null;
}
