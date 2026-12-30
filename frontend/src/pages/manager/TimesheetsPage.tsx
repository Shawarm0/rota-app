import { useMemo, useState } from "react";
import { Select } from "../../components/ui/Select";
import clsx from "clsx";
import { TopBar } from "../../components/layout/TopBar";
import { StorePicker } from "../../components/layout/StorePicker";
import { Card } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Menu } from "../../components/ui/Menu";
import { Modal } from "../../components/ui/Modal";
import { Segmented } from "../../components/ui/Segmented";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { TimeField } from "../../components/ui/TimeField";
import { DateField } from "../../components/ui/DatePicker";
import { toast } from "../../components/ui/Toast";
import { confirmAction } from "../../lib/confirm";
import { addDays, fromDateString, getMonday, toDateString } from "../../lib/dateUtils";
import { durationText } from "../../lib/durations";
import { pounds } from "../../lib/money";
import { useStoreView } from "../../hooks/useStoreView";
import { usePermissions } from "../../hooks/usePermissions";
import { useFeatures } from "../../hooks/useFeatures";
import { useApproveEntries, useCreateEntry, useDeleteEntry, useTimesheet, useUpdateEntry } from "../../hooks/useTime";
import { useUsers } from "../../hooks/useUsers";
import * as timeApi from "../../api/time.api";
import type { SheetEntry, SheetShift } from "../../api/time.api";
import { Check, ChevronLeft, ChevronRight, Download, FileText, Pencil, Plus, Timer, Trash2 } from "lucide-react";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneTimesheets } from "../../phone/Timesheets";

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const localDate = (iso: string) => toDateString(new Date(iso));
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const minutesOf = (iso: string) => {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
};
// A date and "HH:MM" in the viewer's (UK) time, as an instant
const instant = (date: string, time: string) => new Date(`${date}T${time}:00`).toISOString();
const dayTitle = (date: string) => fromDateString(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
const payOf = (minutes: number, pencePerHour: number | null) => (pencePerHour === null ? null : Math.round((minutes / 60) * pencePerHour));

// What a shift pays when the rota's hours are the hours
const shiftPay = (s: SheetShift) => {
  const pay = payOf(s.minutes, s.pencePerHour);
  return s.salaried ? "Salary" : pay === null ? "No rate" : pounds(pay);
};

// How clocked times differ from the rota: late, left early, stayed on
function differences(entry: SheetEntry, shift: SheetShift | undefined) {
  // Hours with no shift already say "Not on the rota" beside the name
  if (!shift) return [];
  const out: string[] = [];
  const late = minutesOf(entry.clockIn) - toMin(shift.startTime);
  if (late > 5) out.push(`${durationText(late)} late`);
  if (entry.clockOut) {
    let end = toMin(shift.endTime);
    let out_ = minutesOf(entry.clockOut);
    if (end <= toMin(shift.startTime)) end += 1440;
    if (out_ < minutesOf(entry.clockIn)) out_ += 1440;
    if (end - out_ > 5) out.push(`left ${durationText(end - out_)} early`);
    if (out_ - end > 15) out.push(`${durationText(out_ - end)} over`);
  }
  return out;
}

interface EntryForm {
  id?: string;
  userId: string;
  locationId: string;
  shiftId: string | null;
  date: string;
  clockIn: string;
  clockOut: string;
  breakMinutes: string;
  note: string;
  open: boolean;
}

// Hours worked against the rota, for managers to check, approve and send to payroll
export function TimesheetsPage() {
  const { homeStore } = usePermissions();
  const isDesktop = useIsDesktop();
  const { storeId: sharedStore, multi, storeParam } = useStoreView("timesheets");
  const storeId = storeParam ?? sharedStore ?? (multi ? "" : homeStore?.id ?? "");
  const stores = storeParam ? storeParam.split(",") : storeId ? [storeId] : undefined;
  const [monday, setMonday] = useState(() => toDateString(getMonday(new Date())));
  const sunday = toDateString(addDays(fromDateString(monday), 6));
  const { data, isLoading } = useTimesheet(monday, sunday, stores);
  const approve = useApproveEntries();
  const updateEntry = useUpdateEntry();
  const createEntry = useCreateEntry();
  const deleteEntry = useDeleteEntry();
  const [form, setForm] = useState<EntryForm | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportRange, setExportRange] = useState<"week" | "lastWeek" | "month" | "lastMonth">("week");
  const [exportFormat, setExportFormat] = useState<"summary" | "detail">("summary");
  const [exportFile, setExportFile] = useState<"csv" | "pdf">("csv");
  // "" is everyone; otherwise one person's hours
  const [exportPerson, setExportPerson] = useState("");
  const { data: allPeople } = useUsers();
  const openExport = (personId = "") => {
    setExportPerson(personId);
    if (personId) {
      setExportFile("pdf");
      setExportRange("week");
    }
    setExporting(true);
  };
  const [downloading, setDownloading] = useState(false);

  const showPay = !!data?.showPay;
  // Without clocking in on their plan, the hours and pay are simply the published rota's
  const { has } = useFeatures();
  const clocks = data?.clocks ?? has("CLOCKING");
  const today = toDateString(new Date());
  const nowMin = minutesOf(new Date().toISOString());

  // Each day: rota'd shifts with what was clocked against them, plus hours not on the rota
  const days = useMemo(() => {
    if (!data) return [];
    return Array.from({ length: 7 }, (_, i) => {
      const date = toDateString(addDays(fromDateString(monday), i));
      const shifts = data.shifts.filter((s) => s.date.slice(0, 10) === date);
      const entries = data.entries.filter((e) => localDate(e.clockIn) === date);
      const rows = [
        ...shifts.map((s) => ({ key: s.id, person: s.user, shift: s, entries: entries.filter((e) => e.shiftId === s.id) })),
        ...entries.filter((e) => !e.shiftId || !shifts.some((s) => s.id === e.shiftId)).map((e) => ({ key: e.id, person: e.user, shift: undefined, entries: [e] })),
      ].sort((a, b) => (a.shift?.startTime ?? timeOf(a.entries[0].clockIn)).localeCompare(b.shift?.startTime ?? timeOf(b.entries[0].clockIn)));
      return { date, rows };
    }).filter((d) => d.rows.length);
  }, [data, monday]);

  const pending = data?.entries.filter((e) => e.status === "PENDING") ?? [];
  const clockedIn = data?.entries.filter((e) => e.status === "OPEN") ?? [];
  const rotaMinutes = data?.shifts.reduce((m, s) => m + s.minutes, 0) ?? 0;
  const workedMinutes = clocks ? (data?.entries.reduce((m, e) => m + e.workedMinutes, 0) ?? 0) : rotaMinutes;
  const salaries = data?.salaries ?? [];
  const salaryTotal = salaries.reduce((p, s) => p + s.pence, 0);
  // Each stretch of paid hours: what was clocked, or the shift itself
  const paid = clocks
    ? (data?.entries ?? []).map((e) => ({ minutes: e.workedMinutes, pencePerHour: e.pencePerHour, salaried: e.salaried }))
    : (data?.shifts ?? []);
  // Hourly pay for the hours worked, plus salaries for the week (paid whatever the hours)
  const workedPay = paid.reduce((p, x) => p + (x.salaried ? 0 : (payOf(x.minutes, x.pencePerHour) ?? 0)), 0) + salaryTotal;
  const missing = !clocks ? 0 : days.reduce((n, d) => n + d.rows.filter((r) => r.shift && !r.entries.length && (d.date < today || (d.date === today && toMin(r.shift.endTime) < nowMin))).length, 0);

  // Per person for the week
  const people = useMemo(() => {
    const map = new Map<string, { id: string; name: string; rota: number; worked: number; pay: number; noRate: boolean; salary: string | null }>();
    const row = (u: { id: string; firstName: string; lastName: string }) => {
      const r = map.get(u.id) ?? { id: u.id, name: `${u.firstName} ${u.lastName}`, rota: 0, worked: 0, pay: 0, noRate: false, salary: null };
      map.set(u.id, r);
      return r;
    };
    const work = (u: SheetShift["user"], minutes: number, x: { salaried: boolean; pencePerHour: number | null }) => {
      const r = row(u);
      r.worked += minutes;
      if (x.salaried) return;
      const p = payOf(minutes, x.pencePerHour);
      if (p === null) r.noRate = true;
      else r.pay += p;
    };
    for (const s of data?.shifts ?? []) {
      row(s.user).rota += s.minutes;
      if (!clocks) work(s.user, s.minutes, s);
    }
    for (const e of data?.entries ?? []) work(e.user, e.workedMinutes, e);
    // Salaried people show even with no hours: they're paid anyway
    for (const s of data?.salaries ?? []) {
      const r = row(s.user);
      r.pay += s.pence;
      r.salary = s.salary;
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [data, clocks]);

  const openEdit = (e: SheetEntry) =>
    setForm({
      id: e.id,
      userId: e.userId,
      locationId: e.locationId ?? "",
      shiftId: e.shiftId,
      date: localDate(e.clockIn),
      clockIn: timeOf(e.clockIn),
      clockOut: e.clockOut ? timeOf(e.clockOut) : "",
      breakMinutes: String(e.breakMinutes),
      note: e.note ?? "",
      open: e.status === "OPEN",
    });
  const openAdd = (shift?: SheetShift) =>
    setForm({
      userId: shift?.userId ?? "",
      locationId: shift?.rota.location?.id ?? data?.stores[0]?.id ?? "",
      shiftId: shift?.id ?? null,
      date: shift?.date.slice(0, 10) ?? today,
      clockIn: shift?.startTime ?? "09:00",
      clockOut: shift?.endTime ?? "17:00",
      breakMinutes: "0",
      note: "",
      open: false,
    });

  const saveForm = () => {
    if (!form) return;
    const clockIn = instant(form.date, form.clockIn);
    // A clock-out at or before the clock-in is the next morning
    const outDate = form.clockOut && toMin(form.clockOut) <= toMin(form.clockIn) ? toDateString(addDays(fromDateString(form.date), 1)) : form.date;
    const clockOut = form.clockOut ? instant(outDate, form.clockOut) : null;
    const input = { clockIn, clockOut, breakMinutes: Number(form.breakMinutes) || 0, note: form.note.trim() || null };
    if (form.id) updateEntry.mutate({ id: form.id, ...input }, { onSuccess: () => setForm(null) });
    else createEntry.mutate({ ...input, userId: form.userId, locationId: form.locationId, shiftId: form.shiftId }, { onSuccess: () => setForm(null) });
  };
  const formValid =
    !!form &&
    /^\d{2}:\d{2}$/.test(form.clockIn) &&
    (form.open ? !form.clockOut || /^\d{2}:\d{2}$/.test(form.clockOut) : /^\d{2}:\d{2}$/.test(form.clockOut)) &&
    !!form.userId &&
    !!form.locationId;

  const remove = (e: SheetEntry) =>
    confirmAction({
      title: `Delete ${e.user.firstName}'s hours?`,
      body: `${timeOf(e.clockIn)}–${e.clockOut ? timeOf(e.clockOut) : "now"} on ${dayTitle(localDate(e.clockIn))}. They won't be paid for them.`,
      confirmLabel: "Delete",
    }).then((ok) => ok && deleteEntry.mutate(e.id));

  const download = async () => {
    const now = new Date();
    const thisMonday = getMonday(now);
    const range = {
      week: [monday, sunday],
      lastWeek: [toDateString(addDays(thisMonday, -7)), toDateString(addDays(thisMonday, -1))],
      month: [toDateString(new Date(now.getFullYear(), now.getMonth(), 1)), toDateString(new Date(now.getFullYear(), now.getMonth() + 1, 0))],
      lastMonth: [toDateString(new Date(now.getFullYear(), now.getMonth() - 1, 1)), toDateString(new Date(now.getFullYear(), now.getMonth(), 0))],
    }[exportRange];
    setDownloading(true);
    try {
      const { waiting } = await timeApi.exportPayroll(range[0], range[1], stores, exportFormat, exportFile, exportPerson || undefined);
      setExporting(false);
      toast(
        waiting ? `Downloaded. ${waiting} ${waiting === 1 ? "entry isn't" : "entries aren't"} approved yet, so ${waiting === 1 ? "it's" : "they're"} not included.` : "Downloaded",
        waiting ? "info" : "success",
      );
    } catch {
      toast("Couldn't download the hours", "error");
    } finally {
      setDownloading(false);
    }
  };

  const peopleChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of data?.shifts ?? []) map.set(s.userId, `${s.user.firstName} ${s.user.lastName}`);
    for (const e of data?.entries ?? []) map.set(e.userId, `${e.user.firstName} ${e.user.lastName}`);
    return [...map].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data]);
  // Anyone who could have hours: this week's people plus the rest of the team
  const exportChoices = useMemo(() => {
    const map = new Map(peopleChoices);
    for (const u of allPeople ?? []) if (!map.has(u.id)) map.set(u.id, `${u.firstName} ${u.lastName}`);
    return [...map].sort((a, b) => a[1].localeCompare(b[1]));
  }, [peopleChoices, allPeople]);
  const exportName = exportChoices.find(([id]) => id === exportPerson)?.[1];

  return (
    <>
      {/* Phones: a day at a time (src/phone), with the same dialogs as below */}
      {!isDesktop ? (
        <PhoneTimesheets
          monday={monday}
          onMonday={setMonday}
          loading={isLoading}
          clocks={clocks}
          days={days}
          people={people}
          pending={pending}
          clockedIn={clockedIn}
          workedMinutes={workedMinutes}
          missing={missing}
          showPay={showPay}
          workedPay={workedPay}
          ended={(date, shift) => date < today || (date === today && toMin(shift.endTime) < nowMin && toMin(shift.endTime) > toMin(shift.startTime))}
          timeOf={timeOf}
          flags={differences}
          payOf={payOf}
          onApprove={(ids) => approve.mutate(ids)}
          approving={approve.isPending}
          onEdit={openEdit}
          onAdd={openAdd}
          onDelete={remove}
          onExport={openExport}
        />
      ) : (
      <>
      <TopBar
        title="Timesheets"
        subtitle={`${fromDateString(monday).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${fromDateString(sunday).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}
        actions={
          <>
            {pending.length > 0 && (
              <Button variant="secondary" onClick={() => approve.mutate(pending.map((e) => e.id))} loading={approve.isPending}>
                <Check className="h-4 w-4" /> Approve all ({pending.length})
              </Button>
            )}
            {clocks && (
              <Button variant="secondary" onClick={() => openAdd()}>
                <Plus className="h-4 w-4" /> Add hours
              </Button>
            )}
            <Button onClick={() => openExport()}>
              <Download className="h-4 w-4" /> Export for payroll
            </Button>
          </>
        }
      />
      <div className="flex max-w-[1100px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        <div className="flex flex-wrap items-center gap-2">
          <StorePicker screen="timesheets" />
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" aria-label="Previous week" onClick={() => setMonday(toDateString(addDays(fromDateString(monday), -7)))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setMonday(toDateString(getMonday(new Date())))}>
              This week
            </Button>
            <Button size="sm" variant="ghost" aria-label="Next week" onClick={() => setMonday(toDateString(addDays(fromDateString(monday), 7)))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {clockedIn.length > 0 && (
          <Card padding={false} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <Timer className="h-4 w-4 text-ok" /> Clocked in now
              </span>
              {clockedIn.map((e) => (
                <span key={e.id} className="rounded-full bg-ok-soft px-2.5 py-1 text-[13px] text-ok">
                  {e.user.firstName} {e.user.lastName} · since {timeOf(e.clockIn)}
                  {e.breakStartedAt && " · on a break"}
                </span>
              ))}
            </div>
          </Card>
        )}

        {!clocks && <p className="text-[13px] text-fg-3">These hours are each shift's times on the published rota. To change someone's hours, change their shift.</p>}

        <div className={clsx("grid grid-cols-2 gap-3", !clocks ? "sm:grid-cols-3" : showPay ? "sm:grid-cols-5" : "sm:grid-cols-4")}>
          {[
            ...(clocks
              ? [
                  ["Rota'd", durationText(rotaMinutes)],
                  ["Worked", durationText(workedMinutes)],
                  ["Waiting for approval", String(pending.length)],
                  ["Missing clock-ins", String(missing)],
                ]
              : [
                  ["Hours", durationText(rotaMinutes)],
                  ["Shifts", String(data?.shifts.length ?? 0)],
                ]),
            ...(showPay ? [[salaryTotal ? "Pay inc. salaries" : clocks ? "Pay so far" : "Pay", pounds(workedPay)]] : []),
          ].map(([label, value]) => (
            <div key={label} className="rounded-card border border-line bg-white px-4 py-3">
              <p className="text-[13px] text-fg-3">{label}</p>
              <p className={clsx("tnum mt-0.5 text-xl font-semibold", label === "Missing clock-ins" && value !== "0" && "text-bad")}>{value}</p>
            </div>
          ))}
        </div>

        {isLoading ? (
          <Card padding={false}>
            <ListSkeleton rows={5} />
          </Card>
        ) : !days.length ? (
          <Card>
            <p className="text-sm text-fg-3">No shifts or hours this week.</p>
          </Card>
        ) : (
          days.map((d) => (
            <Card key={d.date} padding={false} className="overflow-hidden">
              <p className="border-b border-line-soft bg-canvas px-4 py-2 text-[13px] font-medium text-fg-2 sm:px-5">{dayTitle(d.date)}</p>
              <ul className="divide-y divide-line-soft">
                {d.rows.map((r) => {
                  const ended = r.shift && (d.date < today || (d.date === today && toMin(r.shift.endTime) < nowMin && toMin(r.shift.endTime) > toMin(r.shift.startTime)));
                  return (
                    <li key={r.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                      <div className="flex min-w-[170px] flex-1 items-center gap-3">
                        <Avatar userId={r.person.id} firstName={r.person.firstName} lastName={r.person.lastName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{r.person.firstName} {r.person.lastName}</p>
                          <p className="tnum text-[13px] text-fg-3">{!r.shift ? "Not on the rota" : clocks ? `Rota ${r.shift.startTime}–${r.shift.endTime}` : (r.shift.location ?? r.shift.rota.location?.name)}</p>
                        </div>
                      </div>
                      {!clocks && r.shift ? (
                        <div className="tnum flex items-center gap-x-4 text-sm">
                          <span>{r.shift.startTime}–{r.shift.endTime}</span>
                          <span className="min-w-[64px] text-right font-semibold">{durationText(r.shift.minutes)}</span>
                          {showPay && <span className="min-w-[72px] text-right text-fg-2">{shiftPay(r.shift)}</span>}
                        </div>
                      ) : !r.entries.length ? (
                        <div className="flex items-center gap-2">
                          {ended ? <Badge variant="red">No clock-in</Badge> : <span className="text-[13px] text-fg-3">Not clocked in yet</span>}
                          {ended && (
                            <Button size="sm" variant="secondary" onClick={() => openAdd(r.shift)}>
                              Add hours
                            </Button>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {r.entries.map((e) => {
                            const flags = differences(e, r.shift);
                            const pay = payOf(e.workedMinutes, e.pencePerHour);
                            return (
                              <div key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="tnum text-sm">
                                  {timeOf(e.clockIn)}–{e.clockOut ? timeOf(e.clockOut) : "now"}
                                  {e.breakMinutes > 0 && <span className="text-fg-3"> · {durationText(e.breakMinutes)} break</span>}
                                </span>
                                <span className="tnum text-sm font-semibold">{durationText(e.workedMinutes)}</span>
                                {showPay && <span className="tnum text-[13px] text-fg-2">{e.salaried ? "Salary" : pay === null ? "No rate" : pounds(pay)}</span>}
                                {flags.map((f) => (
                                  <Badge key={f} variant="yellow">{f}</Badge>
                                ))}
                                {e.editedById && <Badge variant="gray">Edited</Badge>}
                                {e.clockOutUndone && <Badge variant="gray">Clock-out undone</Badge>}
                                {e.clockInDistanceM !== null && e.clockInDistanceM > (e.location?.clockRadiusMeters ?? 100) && (
                                  <Badge variant="yellow">Clocked in {e.clockInDistanceM} m away</Badge>
                                )}
                                {e.status === "OPEN" ? (
                                  <Badge variant="green">Clocked in</Badge>
                                ) : e.status === "APPROVED" ? (
                                  <Badge variant="green">Approved</Badge>
                                ) : (
                                  <Button size="sm" variant="secondary" onClick={() => approve.mutate([e.id])}>
                                    <Check className="h-3.5 w-3.5" /> Approve
                                  </Button>
                                )}
                                <Menu
                                  label={`Options for ${e.user.firstName}'s hours`}
                                  items={[
                                    { label: "Edit times", icon: Pencil, onSelect: () => openEdit(e) },
                                    { label: "Delete", icon: Trash2, onSelect: () => remove(e), danger: true },
                                  ]}
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))
        )}

        {people.length > 0 && (
          <Card padding={false} className="overflow-hidden">
            <p className="border-b border-line-soft bg-canvas px-4 py-2 text-[13px] font-medium text-fg-2 sm:px-5">Week by person</p>
            <div className="relative overflow-x-auto">
            <table className="tnum w-full text-sm">
              <thead>
                <tr className="text-left text-[13px] text-fg-3">
                  <th className="px-4 py-2 font-normal sm:px-5">Person</th>
                  {clocks && <th className="hidden px-2 py-2 text-right font-normal sm:table-cell">Rota'd</th>}
                  <th className="px-2 py-2 text-right font-normal">{clocks ? "Worked" : "Hours"}</th>
                  {clocks && <th className="px-2 py-2 text-right font-normal">Difference</th>}
                  {showPay && <th className="px-2 py-2 text-right font-normal">Pay</th>}
                  <th className="w-12 px-2 py-2 pr-3 sm:pr-4"><span className="sr-only">Download</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {people.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2 sm:px-5">{p.name}</td>
                    {clocks && <td className="hidden px-2 py-2 text-right sm:table-cell">{durationText(p.rota)}</td>}
                    <td className="px-2 py-2 text-right">{durationText(p.worked)}</td>
                    {clocks && (
                    <td className={clsx("px-2 py-2 text-right", p.worked - p.rota > 30 ? "text-warn" : p.rota - p.worked > 30 ? "text-bad" : "text-fg-3")}>
                      {p.worked === p.rota ? "—" : `${p.worked > p.rota ? "+" : "−"}${durationText(Math.abs(p.worked - p.rota))}`}
                    </td>
                    )}
                    {showPay && (
                      <td className="px-2 py-2 text-right">
                        {p.noRate && !p.pay ? <span className="text-fg-3">No rate</span> : pounds(p.pay)}
                        {p.noRate && p.pay > 0 && <span className="text-fg-3"> + hours with no rate</span>}
                        {p.salary && <span className="block text-[12px] text-fg-3">Salary, {p.salary}</span>}
                      </td>
                    )}
                    <td className="px-2 py-1 pr-3 text-right sm:pr-4">
                      <button
                        type="button"
                        onClick={() => openExport(p.id)}
                        title={`Download ${p.name}'s ${showPay ? "hours and pay" : "hours"} as a PDF`}
                        aria-label={`Download ${p.name}'s ${showPay ? "hours and pay" : "hours"} as a PDF`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-canvas hover:text-fg focus-visible:outline-2 focus-visible:outline-iris"
                      >
                        <FileText className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </Card>
        )}
      </div>
      </>
      )}

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? "Edit hours" : "Add hours"}
        description={form?.id ? "They'll need approving again" : "For someone who forgot to clock in"}
        footer={
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
            <Button onClick={saveForm} disabled={!formValid} loading={updateEntry.isPending || createEntry.isPending}>Save</Button>
          </div>
        }
      >
        {form && (
          <div className="flex flex-col gap-4">
            {!form.id && (
              <>
                <Select
                  id="hoursPerson"
                  label="Person"
                  value={form.userId}
                  onChange={(e) => setForm({ ...form, userId: e.target.value })}
                  options={[{ value: "", label: "Choose someone" }, ...peopleChoices.map(([id, name]) => ({ value: id, label: name }))]}
                />
                {(data?.stores.length ?? 0) > 1 && (
                  <Select
                    id="hoursStore"
                    label={term.Store}
                    value={form.locationId}
                    onChange={(e) => setForm({ ...form, locationId: e.target.value })}
                    options={(data?.stores ?? []).map((s) => ({ value: s.id, label: s.name }))}
                  />
                )}
                <DateField label="Date" value={form.date} max={today} onChange={(date) => setForm({ ...form, date })} />
              </>
            )}
            <div className="flex items-end gap-2">
              <TimeField label="Clock in" value={form.clockIn} onChange={(clockIn) => setForm({ ...form, clockIn })} wrapperClassName="w-[120px]" />
              <TimeField label={form.open ? "Clock out (optional)" : "Clock out"} value={form.clockOut} onChange={(clockOut) => setForm({ ...form, clockOut })} wrapperClassName="w-[150px]" />
            </div>
            <Input
              id="entryBreak"
              label="Break (minutes)"
              inputMode="numeric"
              value={form.breakMinutes}
              onChange={(e) => setForm({ ...form, breakMinutes: e.target.value.replace(/\D/g, "") })}
              wrapperClassName="max-w-[160px]"
            />
            <Input id="entryNote" label="Note (optional)" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
        )}
      </Modal>

      <Modal
        open={exporting}
        onClose={() => setExporting(false)}
        title={exportName ? `Export ${exportName}'s hours` : "Export for payroll"}
        description={
          exportName
            ? `${exportName}'s ${clocks ? "approved hours" : "hours on the rota"}${showPay ? " and pay" : ""}, shift by shift, as a PDF to print and sign or a spreadsheet`
            : `${clocks ? "Approved hours" : "Hours on the published rota"} as a spreadsheet for Excel or your payroll software, or as a PDF to print and sign off`
        }
        footer={
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={() => setExporting(false)}>Cancel</Button>
            <Button onClick={download} loading={downloading}>
              <Download className="h-4 w-4" /> Download
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <Select
            id="exportPeriod"
            label="Period"
            value={exportRange}
            onChange={(e) => setExportRange(e.target.value as typeof exportRange)}
            options={[
              {
                value: "week",
                label: `The week shown (${fromDateString(monday).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${fromDateString(sunday).toLocaleDateString("en-GB", { day: "numeric", month: "short" })})`,
              },
              { value: "lastWeek", label: "Last week" },
              { value: "month", label: "This month" },
              { value: "lastMonth", label: "Last month" },
            ]}
          />
          <Select
            id="exportWho"
            label="Who"
            value={exportPerson}
            onChange={(e) => setExportPerson(e.target.value)}
            options={[{ value: "", label: "Everyone" }, ...exportChoices.map(([id, name]) => ({ value: id, label: name }))]}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-fg-2">File</span>
            <Segmented<"csv" | "pdf">
              label="File"
              value={exportFile}
              onChange={setExportFile}
              options={[
                { value: "csv", label: "Spreadsheet (CSV)" },
                { value: "pdf", label: "PDF" },
              ]}
            />
          </div>
          {/* One person's PDF always lists every shift with their total */}
          {!(exportPerson && exportFile === "pdf") && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-medium text-fg-2">What's in it</span>
              <Segmented<"summary" | "detail">
                label="What's in it"
                value={exportFormat}
                onChange={setExportFormat}
                options={[
                  { value: "summary", label: exportPerson ? "Their total" : "Total per person" },
                  { value: "detail", label: "Every shift" },
                ]}
              />
            </div>
          )}
          <p className="text-[13px] text-fg-3">
            {exportPerson && exportFile === "pdf"
              ? "Every shift, their total, and lines for you both to sign. "
              : exportFile === "pdf" && exportFormat === "detail"
                ? "Each person's total, then every shift. "
                : ""}
            {showPay ? "Includes pay, with salaries for the period." : "Hours only. The owner's export includes pay."}{" "}
            {clocks ? "Hours waiting for approval aren't included." : "Shifts still to come in the period are included."}
          </p>
        </div>
      </Modal>
    </>
  );
}
