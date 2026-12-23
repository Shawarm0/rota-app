import { useEffect, useMemo, useState } from "react";
import { TopBar } from "../components/layout/TopBar";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { Segmented } from "../components/ui/Segmented";
import { TimeField } from "../components/ui/TimeField";
import { DateField } from "../components/ui/DatePicker";
import { ListSkeleton } from "../components/ui/Skeleton";
import { useAddUnavailableDate, useMyAvailability, useRemoveUnavailableDate, useSaveWeekly } from "../hooks/useTime";
import { WEEKDAYS } from "../lib/availabilityRules";
import { toDateString } from "../lib/dateUtils";
import type { WeeklyDay } from "../api/time.api";
import { CalendarX, Plus, Trash2 } from "lucide-react";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { PhoneAvailability } from "../phone/Availability";

type Choice = "ANY" | "UNAVAILABLE" | "ONLY";
interface DayRow {
  choice: Choice;
  startTime: string;
  endTime: string;
}

const blankWeek = (): DayRow[] => WEEKDAYS.map(() => ({ choice: "ANY", startTime: "09:00", endTime: "17:00" }));
const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const dayText = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// When you can work: a usual week, plus dates you can't. Managers see it while building rotas.
function AvailabilityPageDesktop() {
  const { data: rules, isLoading } = useMyAvailability();
  const saveWeekly = useSaveWeekly();
  const addDate = useAddUnavailableDate();
  const removeDate = useRemoveUnavailableDate();
  const [week, setWeek] = useState<DayRow[]>(blankWeek);
  const [adding, setAdding] = useState(false);
  const [newDate, setNewDate] = useState({ date: "", allDay: true, startTime: "09:00", endTime: "17:00", note: "" });

  // What's saved, as rows
  const savedWeek = useMemo(() => {
    const rows = blankWeek();
    for (const r of rules ?? []) {
      if (r.dayOfWeek === null) continue;
      rows[r.dayOfWeek] = { choice: r.kind, startTime: r.startTime ?? "09:00", endTime: r.endTime ?? "17:00" };
    }
    return rows;
  }, [rules]);
  useEffect(() => setWeek(savedWeek), [savedWeek]);

  const dates = (rules ?? []).filter((r) => r.date).sort((a, b) => a.date!.localeCompare(b.date!));
  const dirty = JSON.stringify(week) !== JSON.stringify(savedWeek);
  const invalid = week.some((d) => d.choice === "ONLY" && (!validTime(d.startTime) || !validTime(d.endTime) || d.startTime === d.endTime));
  const set = (i: number, patch: Partial<DayRow>) => setWeek((w) => w.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  const save = () => {
    const days: WeeklyDay[] = week.flatMap((d, i) =>
      d.choice === "ANY" ? [] : [{ dayOfWeek: i, kind: d.choice, ...(d.choice === "ONLY" && { startTime: d.startTime, endTime: d.endTime }) }],
    );
    saveWeekly.mutate(days);
  };

  const dateReady = !!newDate.date && (newDate.allDay || (validTime(newDate.startTime) && validTime(newDate.endTime) && newDate.startTime !== newDate.endTime));
  const submitDate = () =>
    addDate.mutate(
      {
        date: newDate.date,
        ...(!newDate.allDay && { startTime: newDate.startTime, endTime: newDate.endTime }),
        note: newDate.note.trim() || null,
      },
      {
        onSuccess: () => {
          setAdding(false);
          setNewDate({ date: "", allDay: true, startTime: "09:00", endTime: "17:00", note: "" });
        },
      },
    );

  return (
    <>
      <TopBar title="Availability" subtitle="When you can work. Your managers see this when they build the rota." />
      <div className="flex max-w-[760px] flex-col gap-4 px-4 pb-10 pt-3 md:gap-5 md:px-8 md:pt-0">
        <Card padding={false} className="overflow-hidden">
          <CardHeader title="Your usual week" subtitle="Leave a day on Any time if you can work whenever" divided />
          {isLoading ? (
            <ListSkeleton rows={4} />
          ) : (
            <ul className="divide-y divide-line-soft">
              {WEEKDAYS.map((name, i) => (
                <li key={name} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                  <span className="w-24 text-sm font-medium">{name}</span>
                  <Segmented<Choice>
                    label={`${name} availability`}
                    size="sm"
                    value={week[i].choice}
                    onChange={(choice) => set(i, { choice })}
                    options={[
                      { value: "ANY", label: "Any time" },
                      { value: "ONLY", label: "Only between" },
                      { value: "UNAVAILABLE", label: "Not available" },
                    ]}
                  />
                  {week[i].choice === "ONLY" && (
                    <span className="flex items-center gap-2">
                      <TimeField label="" value={week[i].startTime} onChange={(startTime) => set(i, { startTime })} wrapperClassName="w-[92px]" />
                      <span className="text-sm text-fg-3">to</span>
                      <TimeField label="" value={week[i].endTime} onChange={(endTime) => set(i, { endTime })} wrapperClassName="w-[92px]" />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-end gap-2 border-t border-line-soft px-4 py-3 sm:px-5">
            {dirty && (
              <Button variant="ghost" onClick={() => setWeek(savedWeek)}>
                Undo changes
              </Button>
            )}
            <Button onClick={save} disabled={!dirty || invalid} loading={saveWeekly.isPending}>
              Save
            </Button>
          </div>
        </Card>

        <Card padding={false} className="overflow-hidden">
          <CardHeader
            title="Dates you can't work"
            subtitle="Appointments, exams, anything one-off. For holidays, ask for time off instead."
            divided
            actions={
              <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" /> Add a date
              </Button>
            }
          />
          {!dates.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">None coming up.</p>
          ) : (
            <ul className="divide-y divide-line-soft">
              {dates.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <CalendarX className="h-4 w-4 flex-shrink-0 text-fg-3" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{dayText(d.date!)}</p>
                      <p className="truncate text-[13px] text-fg-3">
                        {d.startTime ? `${d.startTime}–${d.endTime}` : "All day"}
                        {d.note ? ` · ${d.note}` : ""}
                      </p>
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" aria-label={`Remove ${dayText(d.date!)}`} onClick={() => removeDate.mutate(d.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        dirty={!!newDate.date || !!newDate.note}
        title="A date you can't work"
        footer={
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button>
            <Button onClick={submitDate} disabled={!dateReady} loading={addDate.isPending}>Add</Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <DateField label="Date" value={newDate.date} min={toDateString(new Date())} onChange={(date) => setNewDate((d) => ({ ...d, date }))} />
          <Segmented<"day" | "times">
            label="All day or some hours"
            value={newDate.allDay ? "day" : "times"}
            onChange={(v) => setNewDate((d) => ({ ...d, allDay: v === "day" }))}
            options={[
              { value: "day", label: "All day" },
              { value: "times", label: "Some hours" },
            ]}
          />
          {!newDate.allDay && (
            <div className="flex items-end gap-2">
              <TimeField label="From" value={newDate.startTime} onChange={(startTime) => setNewDate((d) => ({ ...d, startTime }))} wrapperClassName="w-[110px]" />
              <TimeField label="To" value={newDate.endTime} onChange={(endTime) => setNewDate((d) => ({ ...d, endTime }))} wrapperClassName="w-[110px]" />
            </div>
          )}
          <Input
            id="unavailableNote"
            label="Why (optional)"
            placeholder="e.g. Dentist"
            maxLength={120}
            value={newDate.note}
            onChange={(e) => setNewDate((d) => ({ ...d, note: e.target.value }))}
          />
        </div>
      </Modal>
    </>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function AvailabilityPage() {
  const isDesktop = useIsDesktop();
  return isDesktop ? <AvailabilityPageDesktop /> : <PhoneAvailability />;
}
