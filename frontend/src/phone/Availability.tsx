import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Trash2 } from "lucide-react";
import clsx from "clsx";
import { PhonePage, BarButton, Group, Row, PhoneLoading } from "./ui";
import { PhoneSheet } from "./PhoneSheet";
import { SwipeRow } from "./SwipeRow";
import { Segmented } from "../components/ui/Segmented";
import { TimeField } from "../components/ui/TimeField";
import { DateField } from "../components/ui/DatePicker";
import { Input } from "../components/ui/Input";
import { useAddUnavailableDate, useMyAvailability, useRemoveUnavailableDate } from "../hooks/useTime";
import { WEEKDAYS } from "../lib/availabilityRules";
import { toDateString } from "../lib/dateUtils";
import { confirmAction } from "../lib/confirm";
import { toast } from "../components/ui/Toast";
import { errorText } from "./errors";
import * as timeApi from "../api/time.api";
import type { AvailabilityRule, WeeklyDay } from "../api/time.api";

type Choice = "ANY" | "UNAVAILABLE" | "ONLY";
interface DayRow {
  choice: Choice;
  startTime: string;
  endTime: string;
}

const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const dayText = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const slug = (i: number) => WEEKDAYS[i].toLowerCase();

function weekOf(rules: AvailabilityRule[] | undefined): DayRow[] {
  const rows: DayRow[] = WEEKDAYS.map(() => ({ choice: "ANY", startTime: "09:00", endTime: "17:00" }));
  for (const r of rules ?? []) {
    if (r.dayOfWeek === null) continue;
    rows[r.dayOfWeek] = { choice: r.kind, startTime: r.startTime ?? "09:00", endTime: r.endTime ?? "17:00" };
  }
  return rows;
}
const describe = (d: DayRow) => (d.choice === "ANY" ? "Any time" : d.choice === "UNAVAILABLE" ? "Not available" : `${d.startTime} – ${d.endTime}`);

// Saving the week without a message each time, as a setting saves as you change it
function useSaveWeekQuietly() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (week: DayRow[]) => {
      const days: WeeklyDay[] = week.flatMap((d, i) =>
        d.choice === "ANY" ? [] : [{ dayOfWeek: i, kind: d.choice, ...(d.choice === "ONLY" && { startTime: d.startTime, endTime: d.endTime }) }],
      );
      return timeApi.saveWeekly(days);
    },
    onSuccess: (rules) => {
      qc.setQueryData(["availability", "mine"], rules);
      qc.invalidateQueries({ queryKey: ["availability", "team"] });
    },
    onError: (err) => toast(errorText(err, "Couldn't save your availability"), "error"),
  });
}

// When you can work: the usual week as a list (each day opens), then dates you can't
export function PhoneAvailability() {
  const { data: rules, isLoading } = useMyAvailability();
  const removeDate = useRemoveUnavailableDate();
  const [adding, setAdding] = useState(false);
  const week = useMemo(() => weekOf(rules), [rules]);
  const dates = (rules ?? []).filter((r) => r.date).sort((a, b) => a.date!.localeCompare(b.date!));

  const remove = async (r: AvailabilityRule) => {
    const ok = await confirmAction({ title: `Remove ${dayText(r.date!)}?`, body: "Your managers will see you as available that day again.", confirmLabel: "Remove" });
    if (ok) removeDate.mutate(r.id);
  };

  return (
    <PhonePage
      title="Availability"
      subtitle="Your managers see this when they build the rota."
      right={
        <BarButton label="Add a date you can't work" onClick={() => setAdding(true)}>
          <Plus />
        </BarButton>
      }
    >
      {isLoading ? (
        <PhoneLoading rows={7} />
      ) : (
        <>
          <Group header="Your usual week">
            {WEEKDAYS.map((name, i) => (
              <Row key={name} to={`/availability/${slug(i)}`} title={name} value={describe(week[i])} />
            ))}
          </Group>
          <Group header="Dates you can't work" footer="Appointments, exams, anything one-off. For holidays, ask for time off instead.">
            {dates.map((d) => (
              <SwipeRow key={d.id} trailing={{ label: "Remove", icon: Trash2, tone: "bad", onAction: () => removeDate.mutate(d.id) }}>
                <Row title={dayText(d.date!)} subtitle={[d.startTime ? `${d.startTime} – ${d.endTime}` : "All day", d.note].filter(Boolean).join(" · ")} onClick={() => remove(d)} />
              </SwipeRow>
            ))}
            <Row icon={Plus} title="Add a date" tone="accent" onClick={() => setAdding(true)} />
          </Group>
        </>
      )}
      <AddDateSheet open={adding} onClose={() => setAdding(false)} />
    </PhonePage>
  );
}

function AddDateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const addDate = useAddUnavailableDate();
  const blank = { date: "", allDay: true, startTime: "09:00", endTime: "17:00", note: "" };
  const [form, setForm] = useState(blank);
  const ready = !!form.date && (form.allDay || (validTime(form.startTime) && validTime(form.endTime) && form.startTime !== form.endTime));
  const close = () => {
    setForm(blank);
    onClose();
  };
  const submit = () =>
    addDate.mutate({ date: form.date, ...(!form.allDay && { startTime: form.startTime, endTime: form.endTime }), note: form.note.trim() || null }, { onSuccess: close });

  return (
    <PhoneSheet
      open={open}
      onClose={close}
      title="Can't work"
      dirty={!!form.date || !!form.note}
      right={
        <BarButton strong disabled={!ready || addDate.isPending} onClick={submit}>
          Add
        </BarButton>
      }
    >
      <div className="flex flex-col gap-4 pt-2">
        <DateField label="Date" value={form.date} min={toDateString(new Date())} onChange={(date) => setForm((f) => ({ ...f, date }))} />
        <Segmented<"day" | "times">
          label="All day or some hours"
          className="flex w-full"
          value={form.allDay ? "day" : "times"}
          onChange={(v) => setForm((f) => ({ ...f, allDay: v === "day" }))}
          options={[
            { value: "day", label: "All day" },
            { value: "times", label: "Some hours" },
          ]}
        />
        {!form.allDay && (
          <div className="grid grid-cols-2 gap-3">
            <TimeField label="From" value={form.startTime} onChange={(startTime) => setForm((f) => ({ ...f, startTime }))} />
            <TimeField label="To" value={form.endTime} onChange={(endTime) => setForm((f) => ({ ...f, endTime }))} />
          </div>
        )}
        <Input id="unavailableNote" label="Why (optional)" placeholder="e.g. Dentist" maxLength={120} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
      </div>
    </PhoneSheet>
  );
}

// One day of the usual week: pick Any time, Only between (with the hours) or Not available.
// Each change saves as it's made, as settings do on a phone.
export function PhoneAvailabilityDay() {
  const { day } = useParams();
  const i = WEEKDAYS.findIndex((d) => d.toLowerCase() === day);
  const { data: rules, isLoading } = useMyAvailability();
  const save = useSaveWeekQuietly();
  const saved = useMemo(() => weekOf(rules), [rules]);
  const [draft, setDraft] = useState<DayRow | null>(null);
  const back = { to: "/availability", label: "Availability" };
  if (i < 0 || isLoading) {
    return (
      <PhonePage title={i < 0 ? "Availability" : WEEKDAYS[i]} large={false} back={back}>
        <PhoneLoading rows={3} />
      </PhonePage>
    );
  }
  const row = draft ?? saved[i];
  const timesOk = row.choice !== "ONLY" || (validTime(row.startTime) && validTime(row.endTime) && row.startTime !== row.endTime);

  const change = (patch: Partial<DayRow>) => {
    const next = { ...row, ...patch };
    setDraft(next);
    const ok = next.choice !== "ONLY" || (validTime(next.startTime) && validTime(next.endTime) && next.startTime !== next.endTime);
    if (ok) save.mutate(saved.map((d, j) => (j === i ? next : d)));
  };

  const options: { value: Choice; label: string; hint: string }[] = [
    { value: "ANY", label: "Any time", hint: "You can work whenever" },
    { value: "ONLY", label: "Only between", hint: "Set the hours below" },
    { value: "UNAVAILABLE", label: "Not available", hint: "Managers see you can't work this day" },
  ];

  return (
    <PhonePage title={WEEKDAYS[i]} large={false} back={back} right={save.isPending ? <span className="text-[15px] text-fg-3">Saving…</span> : undefined}>
      <Group header={`Every ${WEEKDAYS[i]}`}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={row.choice === o.value}
            onClick={() => row.choice !== o.value && change({ choice: o.value })}
            className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-line-soft"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[16px]">{o.label}</span>
              <span className="block text-[13px] text-fg-3">{o.hint}</span>
            </span>
            <Check className={clsx("h-5 w-5 text-iris", row.choice !== o.value && "invisible")} strokeWidth={2.4} />
          </button>
        ))}
      </Group>
      {row.choice === "ONLY" && (
        <Group header="Hours" footer={timesOk ? undefined : "Pick two different times."}>
          <div className="grid grid-cols-2 gap-3 px-4 py-3">
            <TimeField label="From" value={row.startTime} onChange={(startTime) => change({ startTime })} />
            <TimeField label="To" value={row.endTime} onChange={(endTime) => change({ endTime })} />
          </div>
        </Group>
      )}
    </PhonePage>
  );
}
