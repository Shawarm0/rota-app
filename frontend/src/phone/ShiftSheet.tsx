import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import clsx from "clsx";
import { PhoneSheet } from "./PhoneSheet";
import { BarButton, Group, SearchField } from "./ui";
import { Avatar } from "../components/ui/Avatar";
import { Input } from "../components/ui/Input";
import { Select } from "../components/ui/Select";
import { Segmented } from "../components/ui/Segmented";
import { Switch } from "../components/ui/Switch";
import { DateField } from "../components/ui/DatePicker";
import { TimeField } from "../components/ui/TimeField";
import { ShiftRoleField } from "../components/roles/ShiftRoleField";
import { AvailabilityChip, OpenAvatar } from "../components/shifts/PeoplePicker";
import { ShiftTemplatePicker } from "../components/shifts/ShiftTemplatePicker";
import { applyShiftTemplate } from "../lib/shiftTemplates";
import { useDayAvailability } from "../hooks/useAvailability";
import { formatDuration, shiftHours } from "../lib/time";
import { fromDateString } from "../lib/dateUtils";
import { canDo } from "../lib/roles";
import { term } from "../lib/terms";
import type { ShiftStatus } from "../types";
import type { ShiftSheetProps, ShiftValues } from "../components/shifts/ShiftSheet";

const STATUSES: { value: ShiftStatus; label: string }[] = [
  { value: "ASSIGNED", label: "Assigned" },
  { value: "ADDITIONAL", label: "Additional" },
  { value: "AVAILABLE", label: "Open" },
];
const validTime = (t: string) => /^\d{2}:\d{2}$/.test(t);

// The shift form on phones, in two steps: who (everyone, free first), then when. Editing a shift that
// already has someone starts on when; the person can still be changed from there.
export function PhoneShiftSheet({
  open,
  onClose,
  title,
  initial,
  people,
  stores,
  onSubmit,
  submitting,
  submitLabel,
  onDelete,
  pickDate,
  statusChoice,
  coverChoice,
  localShifts,
  localRotaId,
  selfKey,
  extra,
  noneLabel = "Open shift",
  needsStore,
  roles,
}: ShiftSheetProps) {
  const blank: ShiftValues = { userId: "", date: "", startTime: "", endTime: "", location: "", notes: "", categoryId: "", status: "ASSIGNED", requestCover: true };
  const [v, setV] = useState<ShiftValues>({ ...blank, ...initial });
  const [opened, setOpened] = useState<ShiftValues>({ ...blank, ...initial });
  const [errors, setErrors] = useState<{ date?: string; time?: string; store?: string }>({});
  const [step, setStep] = useState<"who" | "when">("who");
  const [query, setQuery] = useState("");
  const dirty = (Object.keys(v) as (keyof ShiftValues)[]).some((k) => (v[k] ?? "") !== (opened[k] ?? ""));

  useEffect(() => {
    if (!open) return;
    const start = { ...blank, ...initial };
    setV(start);
    setOpened(start);
    setErrors({});
    setQuery("");
    // A new shift starts with who; one being changed (or already for someone) with when
    setStep(selfKey || start.userId || start.status === "AVAILABLE" ? "when" : "who");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = <K extends keyof ShiftValues>(k: K, value: ShiftValues[K]) => setV((prev) => ({ ...prev, [k]: value }));
  const availability = useDayAvailability(v.date, { localShifts, localRotaId, enabled: open });
  const forPerson = (userId: string) => availability(userId, v, selfKey);
  const homeStoreOf = (userId: string) => {
    const name = people.find((p) => p.id === userId)?.location?.name;
    return name && stores.some((s) => s.value === name) ? name : "";
  };
  const pickPerson = (userId: string) => {
    setV((prev) => ({
      ...prev,
      userId,
      location: prev.location || (needsStore ? homeStoreOf(userId) : ""),
      status: statusChoice ? (userId ? (prev.status === "AVAILABLE" ? "ASSIGNED" : prev.status) : "AVAILABLE") : prev.status,
    }));
    setStep("when");
  };
  const pickStatus = (status: ShiftStatus) => setV((prev) => ({ ...prev, status, userId: status === "AVAILABLE" ? "" : prev.userId }));

  const submit = () => {
    const next: typeof errors = {};
    if (pickDate && !v.date) next.date = "Pick a day";
    if (!validTime(v.startTime) || !validTime(v.endTime)) next.time = "Set a start and end time";
    else if (v.startTime === v.endTime) next.time = "The end needs to be after the start";
    if (needsStore && !v.location) next.store = `Pick ${term.aStore}`;
    setErrors(next);
    if (Object.keys(next).length) return;
    onSubmit(v);
  };

  const rank = { ok: 0, warn: 1, bad: 2 };
  const ready = !!v.date && availability.ready;
  const role = roles?.find((r) => r.id === v.categoryId);
  const choices = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = people
      .filter((p) => !q || `${p.firstName} ${p.lastName}`.toLowerCase().includes(q) || p.location?.name.toLowerCase().includes(q))
      .map((p) => ({ p, a: ready ? forPerson(p.id) : undefined }));
    // Free people first, those who do the shift's role ahead of the rest
    const does = (p: (typeof people)[number]) => Number(!!role && canDo(p, role.id));
    return list.sort((x, y) => (x.a && y.a ? rank[x.a.tone] - rank[y.a.tone] : 0) || does(y.p) - does(x.p) || x.p.firstName.localeCompare(y.p.firstName));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, role, query, ready, v.date, v.startTime, v.endTime, availability]);

  const person = people.find((p) => p.id === v.userId);
  const hours = validTime(v.startTime) && validTime(v.endTime) && v.startTime !== v.endTime ? shiftHours(v.startTime, v.endTime) : null;
  const overnight = hours !== null && v.endTime <= v.startTime;
  // Only once there's a day to check against
  const clash = person && v.date ? forPerson(person.id) : null;
  const sameSlot = (["userId", "date", "startTime", "endTime"] as const).every((k) => v[k] === opened[k]);
  const blocked = !!clash?.blocked && !(sameSlot && selfKey);
  const label = submitLabel ? submitLabel(v) : "Save";
  const dayLabel = v.date ? fromDateString(v.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) : null;

  if (step === "who") {
    return (
      <PhoneSheet open={open} onClose={onClose} title={title} dirty={dirty} right={selfKey || v.userId ? <BarButton onClick={() => setStep("when")}>Next</BarButton> : undefined}>
        <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-2 bg-canvas px-4 pb-3">
          {/* A new one-off shift: the day first, so the list can put who's free at the top */}
          {pickDate && <DateField label="Day" value={v.date} onChange={(d) => set("date", d)} error={errors.date} />}
          <SearchField value={query} onChange={setQuery} placeholder="Search people" />
          {dayLabel && <p className="tnum px-1 text-[13px] text-fg-3">{ready ? `Free on ${dayLabel} first` : dayLabel}</p>}
        </div>
        <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">
          {(!query || noneLabel.toLowerCase().includes(query.toLowerCase())) && (
            <button type="button" onClick={() => pickPerson("")} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left active:bg-line-soft">
              <OpenAvatar className="!h-9 !w-9" />
              <span className="min-w-0 flex-1">
                <span className="block text-[16px]">{noneLabel}</span>
                <span className="block text-[13px] text-fg-3">{coverChoice ? `Anyone at the ${term.store} can pick it up` : "No one yet"}</span>
              </span>
              <ChevronRight className="h-[18px] w-[18px] text-fg-3/70" strokeWidth={2.2} />
            </button>
          )}
          {choices.map(({ p, a }) => (
            <button
              key={p.id}
              type="button"
              onClick={() => pickPerson(p.id)}
              aria-pressed={v.userId === p.id}
              className={clsx("flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left active:bg-line-soft", v.userId === p.id && "bg-iris-soft/50")}
            >
              <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} size="lg" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[16px]">
                  {p.firstName} {p.lastName}
                </span>
                {(p.location?.name || role) && <span className="block truncate text-[13px] text-fg-3">{role && canDo(p, role.id) ? `Does ${role.name}` : p.location?.name}</span>}
              </span>
              {a && <AvailabilityChip a={a} />}
              <ChevronRight className="h-[18px] w-[18px] flex-shrink-0 text-fg-3/70" strokeWidth={2.2} />
            </button>
          ))}
          {!choices.length && query && <p className="px-4 py-4 text-[15px] text-fg-3">No one called “{query}”.</p>}
        </div>
      </PhoneSheet>
    );
  }

  return (
    <PhoneSheet
      open={open}
      onClose={onClose}
      title={title}
      dirty={dirty}
      left={
        <button type="button" onClick={() => setStep("who")} className="-ml-2 flex h-11 items-center text-[17px] text-iris">
          <ChevronLeft className="h-[26px] w-[26px]" strokeWidth={2.2} /> Who
        </button>
      }
      right={
        <BarButton strong disabled={blocked || submitting} onClick={submit}>
          {submitting ? "Saving…" : label}
        </BarButton>
      }
    >
      <div className="flex flex-col gap-5 pt-1">
        {/* Who, with a tap to change it */}
        <Group className="!mb-0">
          <button type="button" onClick={() => setStep("who")} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-line-soft">
            {person ? <Avatar userId={person.id} firstName={person.firstName} lastName={person.lastName} size="lg" /> : <OpenAvatar className="!h-9 !w-9" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[17px] font-semibold">{person ? `${person.firstName} ${person.lastName}` : noneLabel}</span>
              <span className="tnum block text-[13px] text-fg-3">
                {[dayLabel ?? (pickDate ? "Pick a day" : null), validTime(v.startTime) && validTime(v.endTime) ? `${v.startTime}–${v.endTime}` : null, hours !== null ? `${formatDuration(hours)}${overnight ? " overnight" : ""}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {clash && <AvailabilityChip a={clash} />}
          </button>
        </Group>
        {clash && clash.tone === "bad" && (
          <p className="-mt-3 rounded-[12px] bg-bad-soft px-4 py-2.5 text-[14px] text-bad" role="status">
            {clash.label === "On holiday"
              ? `${person?.firstName} is on holiday that day. Pick someone else or another day.`
              : clash.blocked
                ? `${person?.firstName} is already working ${clash.label.replace("Clashes ", "")}. Change the times or pick someone else.`
                : `${person?.firstName}: ${clash.label.charAt(0).toLowerCase()}${clash.label.slice(1)}. You can still save it.`}
          </p>
        )}
        {coverChoice && !v.userId && (
          <div className="rounded-card bg-white px-4 py-3.5">
            <Switch size="lg" checked={v.requestCover} onChange={(c) => set("requestCover", c)} label="Ask staff to cover it" description="Sends an alert so someone can pick it up now" />
          </div>
        )}

        {pickDate && <DateField label="Day" value={v.date} onChange={(d) => set("date", d)} error={errors.date} />}
        <ShiftTemplatePicker store={v.location} selected={{ startTime: v.startTime, endTime: v.endTime }} onPick={(t) => applyShiftTemplate(t, (field, value) => set(field, value))} />
        <div>
          <div className="grid grid-cols-2 gap-3">
            <TimeField label="Start" value={v.startTime} onChange={(t) => set("startTime", t)} />
            <TimeField label="End" value={v.endTime} onChange={(t) => set("endTime", t)} />
          </div>
          {errors.time && <p className="mt-1.5 text-[13px] text-bad">{errors.time}</p>}
        </div>

        {/* A shift has to be somewhere: not folded away when it's needed */}
        {needsStore && stores.length > 1 && (
          <Select
            id="phone-shift-store-needed"
            label={term.Store}
            value={v.location}
            onChange={(e) => set("location", e.target.value)}
            error={errors.store}
            options={stores.some((o) => o.value === v.location) ? stores : [{ value: v.location, label: v.location || `Pick ${term.aStore}` }, ...stores]}
          />
        )}

        {/* Less often needed: folded away */}
        <details className="group rounded-card bg-white px-4 [&_summary::-webkit-details-marker]:hidden" open={!!((!needsStore && errors.store) || v.notes || v.categoryId || (statusChoice && v.status === "ADDITIONAL"))}>
          <summary className="flex min-h-[50px] cursor-pointer list-none items-center justify-between text-[16px]">
            More options
            <ChevronRight className="h-[18px] w-[18px] text-fg-3/70 transition-transform group-open:rotate-90" strokeWidth={2.2} />
          </summary>
          <div className="flex flex-col gap-4 pb-4">
            {statusChoice && (
              <div>
                <div className="mb-1.5 text-[13px] font-medium text-fg-2">Type</div>
                <Segmented label="Shift type" className="flex w-full" value={v.status} onChange={pickStatus} options={STATUSES} />
              </div>
            )}
            {!needsStore && stores.length > 1 && (
              <Select
                id="phone-shift-store"
                label={term.Store}
                value={v.location}
                onChange={(e) => set("location", e.target.value)}
                error={errors.store}
                options={stores.some((o) => o.value === v.location) ? stores : [{ value: v.location, label: v.location || `Rota's ${term.store}` }, ...stores]}
              />
            )}
            <ShiftRoleField id="phone-shift-role" roles={roles} value={v.categoryId} person={person} onChange={(id) => set("categoryId", id)} />
            <Input id="phone-shift-note" label="Note (optional)" placeholder="Anything they should know" value={v.notes} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </details>
        {extra}
        {onDelete && (
          <button type="button" onClick={onDelete} className="flex min-h-[50px] items-center justify-center gap-2 rounded-card bg-white text-[16px] text-bad active:bg-line-soft">
            <Trash2 className="h-[18px] w-[18px]" /> Delete shift
          </button>
        )}
      </div>
    </PhoneSheet>
  );
}
