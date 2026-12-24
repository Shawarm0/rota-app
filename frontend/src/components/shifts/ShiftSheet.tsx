import { useEffect, useId, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import clsx from "clsx";
import { Modal } from "../ui/Modal";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Button } from "../ui/Button";
import { Segmented } from "../ui/Segmented";
import { Switch } from "../ui/Switch";
import { DateField } from "../ui/DatePicker";
import { TimeField } from "../ui/TimeField";
import { ShiftRoleField } from "../roles/ShiftRoleField";
import { PeoplePicker } from "./PeoplePicker";
import { ShiftTemplatePicker } from "./ShiftTemplatePicker";
import { applyShiftTemplate } from "../../lib/shiftTemplates";
import { useDayAvailability, type DayShift } from "../../hooks/useAvailability";
import { formatDuration, shiftHours } from "../../lib/time";
import { fromDateString } from "../../lib/dateUtils";
import type { JobRole, ShiftStatus, User } from "../../types";
import { canDo } from "../../lib/roles";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneShiftSheet } from "../../phone/ShiftSheet";

export interface ShiftValues {
  userId: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
  // "" for the person's own role, or none
  categoryId: string;
  status: ShiftStatus;
  requestCover: boolean;
}

const STATUSES: { value: ShiftStatus; label: string }[] = [
  { value: "ASSIGNED", label: "Assigned" },
  { value: "ADDITIONAL", label: "Additional" },
  { value: "AVAILABLE", label: "Open" },
];

const validTime = (t: string) => /^\d{2}:\d{2}$/.test(t);

export interface ShiftSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  initial: Partial<ShiftValues>;
  people: User[];
  stores: { value: string; label: string }[];
  onSubmit: (values: ShiftValues) => void;
  submitting?: boolean;
  submitLabel?: (v: ShiftValues) => string;
  onDelete?: () => void;
  // Let them choose the day (a new one-off shift); otherwise the day is fixed and shown in the summary
  pickDate?: boolean;
  // Assigned / Additional / Open, for shifts on a rota
  statusChoice?: boolean;
  // "Ask staff to cover it", for a new open shift
  coverChoice?: boolean;
  // The rota builder's unsaved shifts, so clashes include changes not saved yet
  localShifts?: DayShift[];
  localRotaId?: string | null;
  // The shift being edited, so it doesn't clash with itself
  selfKey?: string;
  // Extra fields under the form, e.g. "Also add on" days in the rota builder
  extra?: React.ReactNode;
  variant?: "dialog" | "panel";
  noneLabel?: string;
  // Lets them pick a role for the shift, for those who can see roles
  roles?: JobRole[];
  // A shift has to be somewhere, so staff there can see it and managers can find it
  needsStore?: boolean;
}

// The one shift form: Additional shift, the rota builder, the calendar and Shifts to cover all use it.
// Phones get it in two steps, who then when (src/phone/ShiftSheet).
export function ShiftSheet(props: ShiftSheetProps) {
  return useIsDesktop() ? <DesktopShiftSheet {...props} /> : <PhoneShiftSheet {...props} />;
}

function DesktopShiftSheet({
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
  variant = "panel",
  noneLabel = "Open shift",
  needsStore,
  roles,
}: ShiftSheetProps) {
  const formId = useId();
  const blank: ShiftValues = { userId: "", date: "", startTime: "", endTime: "", location: "", notes: "", categoryId: "", status: "ASSIGNED", requestCover: true };
  const [v, setV] = useState<ShiftValues>({ ...blank, ...initial });
  const [errors, setErrors] = useState<{ date?: string; time?: string; store?: string }>({});
  // What it opened with, to tell whether anything's been changed
  const [opened, setOpened] = useState<ShiftValues>({ ...blank, ...initial });
  const dirty = (Object.keys(v) as (keyof ShiftValues)[]).some((k) => (v[k] ?? "") !== (opened[k] ?? ""));

  // Fresh values each time it opens
  useEffect(() => {
    if (open) {
      setV({ ...blank, ...initial });
      setOpened({ ...blank, ...initial });
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = <K extends keyof ShiftValues>(k: K, value: ShiftValues[K]) => setV((prev) => ({ ...prev, [k]: value }));
  const availability = useDayAvailability(v.date, { localShifts, localRotaId, enabled: open });
  const forPerson = (userId: string) => availability(userId, v, selfKey);

  const homeStoreOf = (userId: string) => {
    const name = people.find((p) => p.id === userId)?.location?.name;
    return name && stores.some((s) => s.value === name) ? name : "";
  };

  // Picking a person fills an open shift; choosing Open clears the person
  const pickPerson = (userId: string) =>
    setV((prev) => ({
      ...prev,
      userId,
      // With no store chosen yet, start with where they're based
      location: prev.location || (needsStore ? homeStoreOf(userId) : ""),
      status: statusChoice ? (userId ? (prev.status === "AVAILABLE" ? "ASSIGNED" : prev.status) : "AVAILABLE") : prev.status,
    }));
  const pickStatus = (status: ShiftStatus) => setV((prev) => ({ ...prev, status, userId: status === "AVAILABLE" ? "" : prev.userId }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (pickDate && !v.date) next.date = "Pick a day";
    if (!validTime(v.startTime) || !validTime(v.endTime)) next.time = "Set a start and end time";
    else if (v.startTime === v.endTime) next.time = "The end needs to be after the start";
    if (needsStore && !v.location) next.store = `Pick ${term.aStore}`;
    setErrors(next);
    if (Object.keys(next).length) return;
    onSubmit(v);
  };

  const person = people.find((p) => p.id === v.userId);
  // For a shift with a role, the people who do it come first
  const role = roles?.find((r) => r.id === v.categoryId);
  const choices = useMemo(() => (role ? [...people].sort((a, b) => Number(canDo(b, role.id)) - Number(canDo(a, role.id))) : people), [people, role]);
  const hours = validTime(v.startTime) && validTime(v.endTime) && v.startTime !== v.endTime ? shiftHours(v.startTime, v.endTime) : null;
  const overnight = hours !== null && v.endTime <= v.startTime;
  const dayLabel = v.date ? fromDateString(v.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : null;
  const clash = person ? forPerson(person.id) : null;
  // Changing only the note, say, on a shift that already clashes is still fine
  const sameSlot = (["userId", "date", "startTime", "endTime"] as const).every((k) => v[k] === opened[k]);
  const blocked = !!clash?.blocked && !(sameSlot && selfKey);
  const label = submitLabel ? submitLabel(v) : "Save";

  return (
    <Modal
      open={open}
      onClose={onClose}
      dirty={dirty}
      variant={variant}
      title={title}
      footer={
        <>
          {onDelete && (
            <Button variant="danger-ghost" type="button" className="-ml-2 px-2" onClick={onDelete}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" form={formId} loading={submitting} disabled={blocked}>
              {label}
            </Button>
          </div>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {/* What they're about to save, in one line */}
        <div className="tnum flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-canvas px-3.5 py-2.5 text-[13px] text-fg-2" aria-live="polite">
          <span className="font-semibold text-fg">{dayLabel ?? "Pick a day"}</span>
          <span aria-hidden="true">·</span>
          <span>{validTime(v.startTime) && validTime(v.endTime) ? `${v.startTime}–${v.endTime}` : "Set times"}</span>
          {hours !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {formatDuration(hours)}
                {overnight && " (overnight)"}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className={clsx(!person && "text-fg-3")}>{person ? `${person.firstName} ${person.lastName}` : noneLabel}</span>
        </div>

        <PeoplePicker
          label="Who"
          people={choices}
          subtitle={role ? (p) => (canDo(p, role.id) ? `Does ${role.name}` : p.location?.name) : undefined}
          value={v.userId}
          onChange={pickPerson}
          noneLabel={noneLabel}
          noneHint={coverChoice ? `Anyone at the ${term.store} can pick it up` : "No one yet"}
          availability={v.date ? forPerson : undefined}
        />
        {clash && clash.tone === "bad" && (
          <p className="-mt-2 rounded-lg bg-bad-soft px-3 py-2 text-[13px] text-bad" role="status">
            {clash.label === "On holiday"
              ? `${person?.firstName} is on holiday that day. Pick someone else or another day.`
              : clash.blocked
                ? `${person?.firstName} is already working ${clash.label.replace("Clashes ", "")}. Change the times or pick someone else.`
                : `${person?.firstName}: ${clash.label.charAt(0).toLowerCase()}${clash.label.slice(1)}. You can still save it.`}
          </p>
        )}
        {coverChoice && !v.userId && (
          <Switch checked={v.requestCover} onChange={(c) => set("requestCover", c)} label="Ask staff to cover it" description="Sends an alert so someone can pick it up now" />
        )}

        {pickDate && <DateField label="Day" value={v.date} onChange={(d) => set("date", d)} error={errors.date} />}

        <ShiftTemplatePicker
          store={v.location}
          selected={{ startTime: v.startTime, endTime: v.endTime }}
          onPick={(t) => applyShiftTemplate(t, (field, value) => set(field, value))}
        />
        <div>
          <div className="grid grid-cols-2 gap-3">
            <TimeField label="Start" value={v.startTime} onChange={(t) => set("startTime", t)} />
            <TimeField label="End" value={v.endTime} onChange={(t) => set("endTime", t)} />
          </div>
          {errors.time && <p className="mt-1.5 text-[13px] text-bad">{errors.time}</p>}
        </div>

        {statusChoice && (
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-fg-2">Type</div>
            <Segmented label="Shift type" className="flex w-full" value={v.status} onChange={pickStatus} options={STATUSES} />
          </div>
        )}
        {stores.length > 1 && (
          <Select
            id={`${formId}-store`}
            label={term.Store}
            value={v.location}
            onChange={(e) => set("location", e.target.value)}
            // A shift with no store of its own uses the rota's; say so rather than look like the first store
            error={errors.store}
            options={stores.some((o) => o.value === v.location) ? stores : [{ value: v.location, label: v.location || `Rota's ${term.store}` }, ...stores]}
          />
        )}
        <ShiftRoleField id={`${formId}-role`} roles={roles} value={v.categoryId} person={person} onChange={(id) => set("categoryId", id)} />
        <Input id={`${formId}-note`} label="Note (optional)" placeholder="Anything they should know" value={v.notes} onChange={(e) => set("notes", e.target.value)} />
        {extra}
      </form>
    </Modal>
  );
}
