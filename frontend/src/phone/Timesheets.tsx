import { useState } from "react";
import { Check, Pencil, Plus, Share, Timer, Trash2 } from "lucide-react";
import { PhonePage, BarButton, Group, Row, PhoneLoading, Pill, BigButton } from "./ui";
import { WeekStrip } from "./WeekStrip";
import { SwipeRow } from "./SwipeRow";
import { ActionSheet } from "./ActionSheet";
import { Avatar } from "../components/ui/Avatar";
import { StorePicker } from "../components/layout/StorePicker";
import { addDays, fromDateString, getMonday, toDateString } from "../lib/dateUtils";
import { durationText } from "../lib/durations";
import { pounds } from "../lib/money";
import type { SheetEntry, SheetShift } from "../api/time.api";

export interface SheetRow {
  key: string;
  person: { id: string; firstName: string; lastName: string };
  shift?: SheetShift;
  entries: SheetEntry[];
}

interface PersonWeek {
  id: string;
  name: string;
  rota: number;
  worked: number;
  pay: number;
  noRate: boolean;
  salary: string | null;
}

interface PhoneTimesheetsProps {
  monday: string;
  onMonday: (monday: string) => void;
  loading: boolean;
  // Whether staff clock in; if not, the rota's shifts are the hours
  clocks: boolean;
  days: { date: string; rows: SheetRow[] }[];
  people: PersonWeek[];
  pending: SheetEntry[];
  clockedIn: SheetEntry[];
  workedMinutes: number;
  missing: number;
  showPay: boolean;
  workedPay: number;
  // Whether a rota'd shift that wasn't clocked has ended (so it's missing, not just not yet)
  ended: (date: string, shift: SheetShift) => boolean;
  timeOf: (iso: string) => string;
  flags: (e: SheetEntry, shift: SheetShift | undefined) => string[];
  payOf: (minutes: number, pencePerHour: number | null) => number | null;
  onApprove: (ids: string[]) => void;
  approving: boolean;
  onEdit: (e: SheetEntry) => void;
  onAdd: (shift?: SheetShift) => void;
  onDelete: (e: SheetEntry) => void;
  onExport: (personId?: string) => void;
}

// Timesheets a day at a time: the week across the top (a red dot on days that need you), then each
// person's hours that day. Tap to change them, swipe right to approve.
export function PhoneTimesheets(p: PhoneTimesheetsProps) {
  const todayKey = toDateString(new Date());
  const weekDays = Array.from({ length: 7 }, (_, i) => toDateString(addDays(fromDateString(p.monday), i)));
  const [picked, setPicked] = useState<string | null>(null);
  // Tapping an entry offers what a swipe does, plus changing the times
  const [entry, setEntry] = useState<{ e: SheetEntry; name: string } | null>(null);
  // Today when it's in the week shown, else the first day that needs something, else Monday
  const needsYou = (date: string) => {
    const d = p.days.find((x) => x.date === date);
    return !!d && p.clocks && d.rows.some((r) => r.entries.some((e) => e.status === "PENDING") || (r.shift && !r.entries.length && p.ended(date, r.shift)));
  };
  const selected = picked && weekDays.includes(picked) ? picked : weekDays.includes(todayKey) ? todayKey : (weekDays.find(needsYou) ?? weekDays[0]);
  const day = p.days.find((d) => d.date === selected);
  const dayPending = (day?.rows ?? []).flatMap((r) => r.entries.filter((e) => e.status === "PENDING"));
  const dayTitle = fromDateString(selected).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });

  return (
    <PhonePage
      title="Timesheets"
      subtitle={`${durationText(p.workedMinutes)}${p.clocks ? " worked" : ""}${p.pending.length ? ` · ${p.pending.length} waiting` : ""}${p.missing ? ` · ${p.missing} missing` : ""}${p.showPay ? ` · ${pounds(p.workedPay)}` : ""}`}
      right={
        <>
          <BarButton label="Export for payroll" onClick={() => p.onExport()}>
            <Share />
          </BarButton>
          {p.clocks && (
            <BarButton label="Add hours" onClick={() => p.onAdd()}>
              <Plus />
            </BarButton>
          )}
        </>
      }
      header={
        <div className="flex flex-col gap-3">
          <StorePicker screen="timesheets" className="self-start" />
          <div>
            <p className="tnum mb-1 px-1 text-[13px] font-medium text-fg-3">{fromDateString(p.monday).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>
            <WeekStrip
              monday={fromDateString(p.monday)}
              selected={fromDateString(selected)}
              onSelect={(d) => setPicked(toDateString(d))}
              onWeek={(n) => {
                p.onMonday(toDateString(addDays(fromDateString(p.monday), n * 7)));
                setPicked(toDateString(addDays(fromDateString(selected), n * 7)));
              }}
              mark={(d) => {
                const ds = toDateString(d);
                return needsYou(ds) ? "alert" : p.days.some((x) => x.date === ds) ? "dot" : null;
              }}
              label="Week"
            />
          </div>
          {p.monday !== toDateString(getMonday(new Date())) && (
            <button type="button" onClick={() => p.onMonday(toDateString(getMonday(new Date())))} className="self-start text-[15px] text-iris">
              Back to this week
            </button>
          )}
        </div>
      }
      bottom={
        dayPending.length > 0 ? (
          <BigButton tone="dark" loading={p.approving} onClick={() => p.onApprove(dayPending.map((e) => e.id))}>
            <Check className="h-[18px] w-[18px]" strokeWidth={2.4} /> Approve {dayPending.length} waiting
          </BigButton>
        ) : undefined
      }
    >
      {selected === todayKey && p.clockedIn.length > 0 && (
        <Group header={<span className="flex items-center gap-1.5"><Timer className="h-3.5 w-3.5 text-ok" /> Clocked in now</span>}>
          {p.clockedIn.map((e) => (
            <Row
              key={e.id}
              leading={<Avatar userId={e.user.id} firstName={e.user.firstName} lastName={e.user.lastName} size="lg" />}
              title={`${e.user.firstName} ${e.user.lastName}`}
              value={`since ${p.timeOf(e.clockIn)}${e.breakStartedAt ? " · break" : ""}`}
              onClick={() => p.onEdit(e)}
            />
          ))}
        </Group>
      )}

      <h2 className="px-1 pb-1.5 text-[15px] font-semibold">{dayTitle}</h2>
      {p.loading ? (
        <PhoneLoading rows={4} />
      ) : !day?.rows.length ? (
        <p className="mb-6 rounded-card bg-white px-4 py-4 text-[15px] text-fg-3">No shifts or hours this day.</p>
      ) : (
        <div className="mb-2 divide-y divide-line-soft overflow-hidden rounded-card bg-white">
          {day.rows.flatMap((r) => {
            const name = `${r.person.firstName} ${r.person.lastName}`;
            const avatar = <Avatar userId={r.person.id} firstName={r.person.firstName} lastName={r.person.lastName} size="lg" />;
            const rota = r.shift ? `Rota ${r.shift.startTime}–${r.shift.endTime}` : "Not on the rota";
            if (!p.clocks && r.shift) {
              const { startTime, endTime, minutes, salaried, pencePerHour, location, rota: at } = r.shift;
              const pay = p.payOf(minutes, pencePerHour);
              return [
                <Row
                  key={r.key}
                  leading={avatar}
                  title={name}
                  subtitle={[`${startTime}–${endTime}`, durationText(minutes), location ?? at.location?.name].filter(Boolean).join(" · ")}
                  value={p.showPay ? (salaried ? "Salary" : pay === null ? "No rate" : pounds(pay)) : undefined}
                />,
              ];
            }
            if (!r.entries.length) {
              const missing = !!r.shift && p.ended(selected, r.shift);
              return [
                <Row
                  key={r.key}
                  leading={avatar}
                  title={name}
                  subtitle={rota}
                  value={missing ? <Pill tone="bad">No clock-in</Pill> : <span className="text-[13px]">Not yet</span>}
                  onClick={missing ? () => p.onAdd(r.shift) : undefined}
                  chevron={missing}
                />,
              ];
            }
            return r.entries.map((e) => {
              const flags = p.flags(e, r.shift);
              const pay = p.payOf(e.workedMinutes, e.pencePerHour);
              const far = e.clockInDistanceM !== null && e.clockInDistanceM > (e.location?.clockRadiusMeters ?? 100);
              const notes = [...flags, ...(far ? [`clocked in ${e.clockInDistanceM} m away`] : []), ...(e.editedById ? ["edited"] : [])];
              return (
                <SwipeRow
                  key={e.id}
                  leading={e.status === "PENDING" ? { label: "Approve", icon: Check, tone: "ok", onAction: () => p.onApprove([e.id]) } : undefined}
                  trailing={{ label: "Delete", icon: Trash2, tone: "bad", onAction: () => p.onDelete(e) }}
                >
                  <button type="button" onClick={() => setEntry({ e, name })} className="flex w-full items-center gap-3 bg-white px-4 py-2.5 text-left active:bg-line-soft">
                    {avatar}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px]">{name}</span>
                      <span className="tnum block text-[13px] text-fg-3">
                        {p.timeOf(e.clockIn)}–{e.clockOut ? p.timeOf(e.clockOut) : "now"} · {durationText(e.workedMinutes)}
                        {p.showPay && ` · ${e.salaried ? "Salary" : pay === null ? "No rate" : pounds(pay)}`}
                      </span>
                      <span className="tnum block text-[13px] text-fg-3">{rota}</span>
                      {notes.length > 0 && <span className="block text-[13px] font-medium text-warn-ink">{notes.join(" · ")}</span>}
                    </span>
                    {e.status === "OPEN" ? <Pill tone="ok">Clocked in</Pill> : e.status === "APPROVED" ? <Pill tone="ok">Approved</Pill> : <Pill tone="warn">Waiting</Pill>}
                  </button>
                </SwipeRow>
              );
            });
          })}
        </div>
      )}
      {!p.clocks && !p.loading && !!day?.rows.length && <p className="mb-6 px-4 text-[13px] text-fg-3">Hours come from the published rota. To change them, change the shift.</p>}
      {dayPending.length > 0 && <p className="mb-6 px-4 text-[13px] text-fg-3">Tap one to approve it or change the times, or swipe right to approve.</p>}

      {p.people.length > 0 && (
        <Group header="Week by person" footer="Tap someone to download their hours.">
          {p.people.map((x) => (
            <Row
              key={x.id}
              title={x.name}
              subtitle={p.clocks ? `Worked ${durationText(x.worked)} of ${durationText(x.rota)} rota'd` : durationText(x.worked)}
              value={p.showPay ? (x.noRate && !x.pay ? "No rate" : pounds(x.pay)) : undefined}
              onClick={() => p.onExport(x.id)}
              chevron
            />
          ))}
        </Group>
      )}
      <ActionSheet
        open={!!entry}
        onClose={() => setEntry(null)}
        title={entry ? `${entry.name} · ${p.timeOf(entry.e.clockIn)}–${entry.e.clockOut ? p.timeOf(entry.e.clockOut) : "now"}` : undefined}
        items={
          entry
            ? [
                { label: "Approve", icon: Check, onSelect: () => p.onApprove([entry.e.id]), hidden: entry.e.status !== "PENDING" },
                { label: "Change the times", icon: Pencil, onSelect: () => p.onEdit(entry.e) },
                { label: "Delete hours", icon: Trash2, onSelect: () => p.onDelete(entry.e), danger: true },
              ]
            : []
        }
      />
    </PhonePage>
  );
}
