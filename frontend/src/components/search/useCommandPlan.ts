import { useNavigate } from "react-router-dom";
import { MAX_ROTA_WEEKS, rotaWeeks, usualWeeks, weeksLabel } from "../../lib/rotaLength";
import { useQuery } from "@tanstack/react-query";
import { readArgs, type Args, type CommandMatch } from "../../lib/search/commands";
import { formatLength, isoDate, minutesBetween, type PersonLike, type StoreLike, type TemplateLike } from "../../lib/search/parse";
import { groupHolidays } from "../../lib/holidayGroups";
import { addDays, fromDateString, getMonday, toDateString } from "../../lib/dateUtils";
import { allNavItems } from "../../lib/navigation";
import { matchesWords } from "../../lib/searchMatch";
import { useTheme } from "../../lib/theme";
import { useOverlays } from "../../lib/overlays";
import { usePermissions } from "../../hooks/usePermissions";
import { useStoreView } from "../../hooks/useStoreView";
import { useTabStores } from "../../hooks/useTabStores";
import { useAuthStore } from "../../stores/authStore";
import { useApprovedHolidays, useHolidayBookingAction, useRequestHoliday } from "../../hooks/useHolidays";
import { useClaimShift, useCreateAdditionalShift, useCrossStoreRequests, useDecideCrossStoreRequest, useRequestCover } from "../../hooks/useShifts";
import { useCopyRota, useCreateRota, useDeleteShift, useUpdateShift } from "../../hooks/useRotas";
import { useDisableUser, useEnableUser } from "../../hooks/useUsers";
import { useCreateShiftTemplate } from "../../hooks/useShiftTemplates";
import { useMarkAllRead } from "../../hooks/useNotifications";
import * as shiftApi from "../../api/shift.api";
import * as holidayApi from "../../api/holiday.api";
import * as dashboardApi from "../../api/dashboard.api";
import { toast } from "../ui/Toast";
import type { Rota, Shift } from "../../types";
import { term } from "../../lib/terms";

export interface PlanField {
  label: string;
  value: string | null;
  // ok: read from what was typed; auto: filled in for them; missing; bad: can't be used
  state: "ok" | "auto" | "missing" | "bad";
  hint?: string;
}
export interface PlanChoice {
  id: string;
  label: string;
  sub?: string;
  // What ↵ does on it, e.g. "Give shift"
  action?: string;
  // Heading it's listed under, e.g. "Who gets it"
  group?: string;
  // Replaces what's typed (to pick between people, say)
  fill?: string;
  run?: () => void;
  person?: PersonLike;
}
export interface Plan {
  title: string;
  fields: PlanField[];
  notes: { tone: "warn" | "info"; text: string }[];
  ready: boolean;
  // What Enter does when ready
  runLabel: string;
  run?: () => void;
  // Ctrl+Enter, or Enter when not ready: the full form with what's known
  alt?: { label: string; run: () => void };
  // Shift+Enter: do it and leave the box on the changed thing, ready for the next change
  keep?: { run: () => void; then: string };
  // Needs a second Enter
  danger?: boolean;
  choices?: PlanChoice[];
  answer?: string[];
  // The next part to type, shown in grey
  next?: string;
}

const day = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const longDay = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const span = (s: string, e: string) => `${s}–${e} (${formatLength(minutesBetween(s, e))})`;
const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;
const storeOfShift = (s: Shift) => s.location ?? s.rota?.location?.name ?? null;
const overlaps = (a: { startTime: string; endTime: string }, b: { start: string; end: string }) => a.startTime < b.end && b.start < a.endTime;
// A day as search reads it back: "3 dec"
const dayText = (d: Date) => `${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "short" }).toLowerCase()}`;

// The shift the typed time means: the one with exactly those times, else the one starting then, else
// the only one it overlaps. Everything else stays listed, closest first.
function pickByTime<T extends { startTime: string; endTime: string }>(list: T[], time: { start: string; end: string } | null | undefined) {
  const sorted = [...list].sort((a, b) => a.startTime.localeCompare(b.startTime));
  if (!time) return { target: sorted.length === 1 ? sorted[0] : null, ranked: sorted, matched: false };
  const exact = sorted.filter((s) => s.startTime === time.start && s.endTime === time.end);
  const sameStart = sorted.filter((s) => s.startTime === time.start);
  const over = sorted.filter((s) => overlaps(s, time));
  const target = exact[0] ?? (sameStart.length === 1 ? sameStart[0] : over.length === 1 ? over[0] : null);
  const score = (s: T) => (exact.includes(s) ? 0 : sameStart.includes(s) ? 1 : over.includes(s) ? 2 : 3);
  return { target, ranked: [...sorted].sort((a, b) => score(a) - score(b)), matched: over.length > 0 };
}

export function useCommandPlan(
  match: CommandMatch | null,
  data: { people: PersonLike[]; stores: StoreLike[]; templates: TemplateLike[]; rotas: Rota[] },
  close: () => void,
): Plan | null {
  const navigate = useNavigate();
  const me = useAuthStore((s) => s.user);
  const perms = usePermissions();
  const { canEditStore, canEditStoreId, isManager, canManageStaff, homeStore } = perms;
  const view = useStoreView();
  const { allowsId, lockedHere } = useTabStores();
  const setTheme = useTheme((s) => s.setChoice);
  const openAddShift = useOverlays((s) => s.openAddShift);

  const id = match?.def.id ?? null;
  const args: Args | null = match ? readArgs(match.def.id, match.rest, { ...data, meId: me?.id }) : null;

  // Data each command needs, only while it's being typed
  const todayIso = toDateString(new Date());
  const date = args?.date ? isoDate(args.date) : id === "on" || id === "off" ? todayIso : null;
  const needsDay = !!date && ["add", "open", "move", "remove", "assign", "on", "off", "cover", "coverOpen"].includes(id ?? "");
  const teamDay = canManageStaff && id !== "cover";
  const { data: dayShifts } = useQuery({
    queryKey: teamDay ? ["allShifts", date, date, ""] : ["myShifts", date, date],
    queryFn: () => (teamDay ? shiftApi.getAllShifts(date!, date!) : shiftApi.getMyShifts(date!, date!)),
    enabled: needsDay,
  });
  const { data: dayOff } = useApprovedHolidays(date ?? undefined, date ?? undefined, needsDay && ["add", "off", "assign", "move"].includes(id ?? ""));
  // Your own time-off requests, so a second one for the same day isn't sent
  const { data: myRequests } = useQuery({ queryKey: ["holidays", undefined], queryFn: () => holidayApi.listHolidayRequests(), enabled: id === "cover" });
  const { data: available } = useQuery({ queryKey: ["availableShifts"], queryFn: shiftApi.getAvailableShifts, enabled: id === "claim" });
  const { data: pending } = useQuery({ queryKey: ["holidays", "PENDING"], queryFn: () => holidayApi.listHolidayRequests("PENDING"), enabled: (id === "approve" || id === "decline") && canManageStaff });
  const { data: crossStore } = useCrossStoreRequests((id === "approve" || id === "decline") && isManager);
  const period = args?.period ?? (id === "hours" || id === "export" ? thisWeekOrMonth(id) : null);
  const from = period ? isoDate(period.from) : null;
  const to = period ? isoDate(period.to) : null;
  const reportStore = args?.store?.id ?? view.storeParam ?? (view.multi ? undefined : homeStore?.id);
  const asTeam = id === "hours" && canManageStaff && !args?.me && (perms.isManager || perms.isAssistantManager);
  const { data: report } = useQuery({
    queryKey: ["hoursReport", from, to, reportStore ?? ""],
    queryFn: () => dashboardApi.getHoursReport(from!, to!, reportStore),
    enabled: asTeam && !!from,
  });
  const { data: myRange } = useQuery({
    queryKey: ["myShifts", from, to],
    queryFn: () => shiftApi.getMyShifts(from!, to!),
    enabled: id === "hours" && !asTeam && !!from,
  });
  const today = toDateString(new Date());
  const ahead = toDateString(addDays(new Date(), 42));
  const nextFor = id === "next" && args?.person?.person && !args.me ? args.person.person : null;
  const { data: upcoming } = useQuery({
    queryKey: nextFor ? ["allShifts", today, ahead, ""] : ["myShifts", today, ahead],
    queryFn: () => (nextFor ? shiftApi.getAllShifts(today, ahead) : shiftApi.getMyShifts(today, ahead)),
    enabled: id === "next",
  });

  const createShift = useCreateAdditionalShift();
  const updateShift = useUpdateShift();
  const deleteShift = useDeleteShift();
  const bookingAction = useHolidayBookingAction();
  const decideCross = useDecideCrossStoreRequest();
  const requestHoliday = useRequestHoliday();
  const requestCover = useRequestCover();
  const claim = useClaimShift();
  const createRota = useCreateRota();
  const copyRota = useCopyRota();
  const disable = useDisableUser();
  const enable = useEnableUser();
  const createTemplate = useCreateShiftTemplate();
  const markAllRead = useMarkAllRead();

  if (!match || !args) return null;
  const def = match.def;
  const go = (to: string) => () => {
    navigate(to);
    close();
  };
  const done = (fn: () => void) => () => {
    fn();
    close();
  };

  // Shared pieces
  const personField = (label = "Person", required = true): PlanField => {
    const pm = args.person;
    if (args.me && me) return { label, value: fullName(me), state: "ok" };
    if (pm?.person) return { label, value: fullName(pm.person), state: "ok" };
    if (pm && pm.choices.length) return { label, value: null, state: "missing", hint: `${pm.choices.length} people match “${pm.typed}”` };
    if (pm) return { label, value: null, state: "bad", hint: `No one called “${pm.typed}”` };
    return { label, value: null, state: required ? "missing" : "auto", hint: "‹person›" };
  };
  const personChoices = (): PlanChoice[] | undefined => {
    const pm = args.person;
    if (!pm || pm.person || !pm.choices.length) return undefined;
    return pm.choices.map((p) => ({
      id: `pick-${p.id}`,
      label: fullName(p),
      sub: data.stores.find((s) => s.id === p.locationId)?.name,
      fill: `${match.verb} ${match.rest.replace(pm.typed, fullName(p))}`,
      person: p,
    }));
  };
  const dayField = (label = "Day", required = true): PlanField =>
    args.date ? { label, value: day(args.date), state: "ok" } : { label, value: null, state: required ? "missing" : "auto", hint: "‹day›" };
  const timeField = (label = "Time"): PlanField =>
    args.time
      ? { label, value: `${span(args.time.start, args.time.end)}${args.time.template ? ` · ${args.time.template.name}` : ""}`, state: "ok" }
      : { label, value: null, state: "missing", hint: "‹time› e.g. 9-5 or early" };
  type Note = Plan["notes"][number];
  const leftoverNote: Note[] = args.leftover.length ? [{ tone: "warn", text: `Not sure what “${args.leftover.join(" ")}” means, so it's left out` }] : [];
  const nextMissing = (fields: PlanField[], parts: string[]) => {
    const i = fields.findIndex((f) => f.state === "missing");
    if (i < 0) return undefined;
    // The field's own placeholder ("‹time›", "to ‹new time or day›"), else the command's
    return fields[i].hint?.match(/(to )?‹[^›]+›/)?.[0] ?? parts[i] ?? `‹${fields[i].label.toLowerCase()}›`;
  };
  // The store a new shift goes to: typed, this tab's, the person's home store, or the first they can change
  const storeFor = (p?: PersonLike | null): { store: StoreLike | null; field: PlanField } => {
    if (args.store) {
      const ok = canEditStore(args.store.name);
      return {
        store: ok ? args.store : null,
        field: { label: term.Store, value: args.store.name, state: ok ? "ok" : "bad", hint: ok ? undefined : lockedHere || view.lockedElsewhere.has(args.store.id) ? "Not in this tab" : `You can't change this ${term.store}` },
      };
    }
    const home = p ? data.stores.find((s) => s.id === p.locationId) : null;
    const pick =
      (view.globalStore && canEditStore(view.globalStore.name) ? view.globalStore : null) ??
      (home && canEditStore(home.name) ? home : null) ??
      data.stores.find((s) => canEditStore(s.name)) ??
      null;
    return { store: pick, field: { label: term.Store, value: pick?.name ?? `No ${term.store}`, state: "auto", hint: data.stores.length > 1 ? `add “at ‹${term.store}›” to change` : undefined } };
  };
  const theirShifts = (pid: string | undefined) => (dayShifts ?? []).filter((s) => s.userId === pid && s.date.slice(0, 10) === date && s.status !== "AVAILABLE");
  const who = args.me ? (me as PersonLike | null) : (args.person?.person ?? null);

  switch (def.id) {
    // ---------- Shifts ----------
    case "add":
    case "open": {
      const isOpen = def.id === "open" || !!args.openShift;
      const person = isOpen ? null : who;
      const pf: PlanField = isOpen ? { label: "Person", value: "Open shift (anyone can pick it up)", state: "ok" } : personField();
      const { store, field: sf } = storeFor(person);
      const fields = [pf, dayField(), timeField(), sf];
      const notes = [...leftoverNote];
      if (person && args.time && date) {
        const clash = theirShifts(person.id).filter((s) => overlaps(s, args.time!));
        if (clash.length) notes.push({ tone: "warn", text: `${person.firstName} is already on ${clash.map((s) => `${s.startTime}–${s.endTime}`).join(", ")} that day` });
        if ((dayOff ?? []).some((h) => h.userId === person.id && h.date.slice(0, 10) === date)) notes.push({ tone: "warn", text: `${person.firstName} is on holiday that day` });
        const home = data.stores.find((s) => s.id === person.locationId);
        if (store && home && home.id !== store.id) notes.push({ tone: "info", text: `${person.firstName} is based at ${home.name}` });
      }
      if (args.note) fields.push({ label: "Note", value: args.note, state: "ok" });
      const ready = fields.every((f) => f.state === "ok" || f.state === "auto") && !!args.date && !!args.time;
      const preset = { userId: person?.id, date: date ?? undefined, startTime: args.time?.start, endTime: args.time?.end, location: store?.name, notes: args.note ?? undefined };
      return {
        title: isOpen ? "Post an open shift" : person ? `Add a shift for ${person.firstName}` : "Add a shift",
        fields,
        notes,
        ready,
        runLabel: isOpen ? "Post open shift" : "Add shift",
        run: done(() =>
          createShift.mutate({
            userId: person?.id,
            date: date!,
            startTime: args.time!.start,
            endTime: args.time!.end,
            location: store?.name,
            notes: args.note ?? undefined,
            requestCover: isOpen || undefined,
          }),
        ),
        alt: { label: "Open the form", run: () => openAddShift(preset) },
        choices: personChoices(),
        next: nextMissing(fields, isOpen ? ["‹person›", "‹day›", "‹time›"] : def.parts),
      };
    }
    case "move": {
      const isOpen = !!args.openShift;
      // A time before "to" picks the shift; changes come after it. Someone's only shift that day
      // needs no picking, so "move tom fri 10-6" still means the new time.
      const hasTo = /\bto\b/i.test(match.rest);
      const pickTime = hasTo || isOpen ? args.time : null;
      const newTime = hasTo || isOpen ? args.newTime : args.time;
      const newDate = args.toDate ?? null;
      const pf: PlanField = isOpen ? { label: "Shift", value: "Open shift", state: "ok" } : personField();
      const fields: PlanField[] = [pf, dayField()];
      const notes = [...leftoverNote];
      const all = date
        ? (isOpen
            ? (dayShifts ?? []).filter((s) => !s.userId && s.status === "AVAILABLE" && s.date.slice(0, 10) === date)
            : who
              ? theirShifts(who.id)
              : []
          ).filter((s) => canEditStore(storeOfShift(s)) && (!args.store || storeOfShift(s) === args.store.name))
        : [];
      const { target, ranked, matched } = pickByTime(all, pickTime);
      if ((who || isOpen) && date && dayShifts && !all.length) notes.push({ tone: "warn", text: `No ${isOpen ? "open shift" : `shift for ${who?.firstName}`} on ${day(args.date!)} that you can change here` });
      if (pickTime && all.length && !matched) notes.push({ tone: "warn", text: `Nothing at ${pickTime.start}–${pickTime.end}; pick one below` });
      const statusName = { ASSIGNED: "Assigned", ADDITIONAL: "Additional", AVAILABLE: "Open" } as const;
      if (target)
        fields.push({
          label: "Now",
          value: [span(target.startTime, target.endTime), storeOfShift(target), statusName[target.status as keyof typeof statusName]].filter(Boolean).join(" · "),
          state: "ok",
        });
      else if (all.length > 1) fields.push({ label: "Shift", value: null, state: "missing", hint: "‹time›, or pick below" });

      // ---- The changes ----
      const changes: PlanField[] = [];
      const data_: Partial<Shift> = {};
      const toPerson = args.newMe ? (me as PersonLike | null) : (args.newPerson?.person ?? null);
      if (newTime) {
        changes.push({ label: "Time", value: span(newTime.start, newTime.end), state: "ok" });
        data_.startTime = newTime.start;
        data_.endTime = newTime.end;
      }
      if (newDate) {
        changes.push({ label: "Day", value: day(newDate), state: "ok" });
        data_.date = isoDate(newDate);
      }
      if (args.newStore) {
        const ok = canEditStore(args.newStore.name);
        changes.push({ label: term.Store, value: args.newStore.name, state: ok ? "ok" : "bad", hint: ok ? undefined : lockedHere || view.lockedElsewhere.has(args.newStore.id) ? "Not in this tab" : `You can't change this ${term.store}` });
        data_.location = args.newStore.name;
      }
      if (args.newPerson && !args.newPerson.person) {
        changes.push({ label: "Give to", value: null, state: args.newPerson.choices.length ? "missing" : "bad", hint: args.newPerson.choices.length ? `${args.newPerson.choices.length} people match “${args.newPerson.typed}”` : `No one called “${args.newPerson.typed}”` });
      }
      if (args.newStatus === "AVAILABLE") {
        changes.push({ label: "Becomes", value: "Open shift (anyone can pick it up)", state: target?.status === "AVAILABLE" ? "bad" : "ok", hint: target?.status === "AVAILABLE" ? "It's already open" : undefined });
        data_.userId = null;
        data_.status = "AVAILABLE";
      } else if (toPerson) {
        const same = toPerson.id === target?.userId;
        changes.push({ label: "Give to", value: fullName(toPerson), state: same ? "bad" : "ok", hint: same ? "It's already theirs" : undefined });
        data_.userId = toPerson.id;
        data_.status = args.newStatus ?? (target && target.status !== "AVAILABLE" ? target.status : "ASSIGNED");
        if (args.newStatus) changes.push({ label: "Type", value: statusName[args.newStatus], state: "ok" });
      } else if (args.newStatus) {
        const needsPerson = target?.status === "AVAILABLE";
        changes.push({ label: "Type", value: statusName[args.newStatus], state: needsPerson ? "bad" : "ok", hint: needsPerson ? "An open shift needs someone first: to ‹name› " + args.newStatus.toLowerCase() : undefined });
        data_.status = args.newStatus;
      }
      if (args.note) {
        changes.push({ label: "Note", value: args.note, state: "ok" });
        data_.notes = args.note;
      }
      const sameAsNow =
        !!target &&
        changes.length > 0 &&
        changes.every((c) => c.state === "ok") &&
        (!data_.startTime || (data_.startTime === target.startTime && data_.endTime === target.endTime)) &&
        (!data_.date || data_.date === target.date.slice(0, 10)) &&
        (data_.location === undefined || data_.location === storeOfShift(target)) &&
        (data_.userId === undefined || (data_.userId ?? null) === target.userId) &&
        (data_.status === undefined || data_.status === target.status) &&
        (data_.notes === undefined || data_.notes === (target.notes ?? ""));
      if (sameAsNow) notes.push({ tone: "warn", text: "That's how it is now" });
      fields.push(...(changes.length ? changes : [{ label: "Change", value: null, state: "missing" as const, hint: `to ‹time, day, person, open, ${term.store} or type›` }]));

      // Things to know about the person it's going to, or the new time
      const checkDay = !newDate || data_.date === date;
      const subject = toPerson ?? (target?.userId ? data.people.find((p) => p.id === target.userId) : null);
      if (target && subject && checkDay && args.newStatus !== "AVAILABLE") {
        const times = { start: data_.startTime ?? target.startTime, end: data_.endTime ?? target.endTime };
        const clash = theirShifts(subject.id).find((s) => s.id !== target.id && overlaps(s, times));
        if (clash) notes.push({ tone: "warn", text: `${subject.firstName} is also on ${clash.startTime}–${clash.endTime}` });
        if (toPerson && (dayOff ?? []).some((h) => h.userId === toPerson.id && h.date.slice(0, 10) === date && h.status === "APPROVED")) notes.push({ tone: "warn", text: `${toPerson.firstName} is on holiday that day` });
      }
      const shiftStoreName = data_.location ?? (target ? storeOfShift(target) : null);
      const home = toPerson ? data.stores.find((st) => st.id === toPerson.locationId) : null;
      if (toPerson && home && shiftStoreName && home.name !== shiftStoreName) notes.push({ tone: "info", text: `${toPerson.firstName} is based at ${home.name}` });
      // A new day outside its rota wouldn't show in the rota builder
      const rota = target ? data.rotas.find((r) => r.id === target.rotaId) : null;
      if (target && newDate && rota && (isoDate(newDate) < rota.startDate.slice(0, 10) || isoDate(newDate) > rota.endDate.slice(0, 10)))
        notes.push({ tone: "warn", text: `${day(newDate)} is outside its rota (${day(fromDateString(rota.startDate.slice(0, 10)))} – ${day(fromDateString(rota.endDate.slice(0, 10)))})` });

      const ready = !!target && changes.length > 0 && changes.every((c) => c.state === "ok") && !sameAsNow;
      const whoText = isOpen ? "open" : who ? fullName(who).toLowerCase() : "";
      // What's typed after "to", kept when picking another shift from the list
      const afterTo = match.rest.match(/\bto\b(.*)$/i)?.[1].trim() ?? (args.time && !hasTo ? `${args.time.start}-${args.time.end}` : "");
      const apply = (after?: () => void) => {
        const before: Partial<Shift> = {
          date: target!.date.slice(0, 10),
          startTime: target!.startTime,
          endTime: target!.endTime,
          location: target!.location,
          notes: target!.notes ?? "",
          userId: target!.userId,
          status: target!.status,
        };
        updateShift.mutate(
          { id: target!.id, data: data_ },
          {
            onSuccess: () => {
              toast(`${isOpen ? "Open shift" : who ? `${who.firstName}'s shift` : "Shift"} changed`, "success", { action: { label: "Undo", onClick: () => updateShift.mutate({ id: target!.id, data: before }) } });
              after?.();
            },
          },
        );
      };
      // Where the next "edit" finds this shift once it's changed
      const nowWho = data_.status === "AVAILABLE" ? "open" : toPerson ? fullName(toPerson).toLowerCase() : whoText;
      const then = target
        ? `edit ${nowWho} ${dayText(newDate ?? args.date!)} ${data_.startTime ?? target.startTime}-${data_.endTime ?? target.endTime} to `
        : "";
      const editPanel = target ? `/calendar?view=day&date=${target.date.slice(0, 10)}&edit=${target.id}` : date ? `/calendar?view=day&date=${date}` : null;
      return {
        title: isOpen ? "Change an open shift" : who ? `Change ${who.firstName}'s shift` : "Change a shift",
        fields,
        notes,
        ready,
        runLabel: "Change shift",
        run: done(() => apply()),
        keep: ready ? { run: () => apply(), then } : undefined,
        alt: editPanel ? { label: target ? "Open the edit panel" : "Open the day", run: go(editPanel) } : undefined,
        choices:
          personChoices() ??
          (args.newPerson && !args.newPerson.person && args.newPerson.choices.length
            ? args.newPerson.choices.map((p) => ({
                id: `to-${p.id}`,
                label: fullName(p),
                sub: data.stores.find((st) => st.id === p.locationId)?.name,
                person: p,
                group: "Give it to",
                fill: `${match.verb} ${match.rest.replace(/\bto\b(.*)$/i, (_m, tail: string) => `to${tail.replace(args.newPerson!.typed, fullName(p).toLowerCase())}`)}`,
              }))
            : ranked
                .filter((s) => s !== target)
                .map((s) => ({
                  id: `mv-${s.id}`,
                  label: `${s.startTime}–${s.endTime}`,
                  sub: storeOfShift(s) ?? undefined,
                  group: target ? "Or another shift that day" : "Which shift",
                  fill: `${match.verb} ${whoText} ${dayText(args.date!)} ${s.startTime}-${s.endTime} to ${afterTo}`.replace(/\s+/g, " ").replace(/to $/, "to "),
                }))),
        next: nextMissing(fields, ["‹person or open›", "‹day›", "to ‹changes›"]),
      };
    }
    case "remove": {
      const isOpen = !!args.openShift;
      const pf: PlanField = isOpen ? { label: "Person", value: "Open shift", state: "ok" } : personField();
      const fields: PlanField[] = [pf, dayField()];
      const notes = [...leftoverNote];
      const all = date
        ? (isOpen ? (dayShifts ?? []).filter((s) => !s.userId && s.date.slice(0, 10) === date) : who ? theirShifts(who.id) : []).filter((s) => canEditStore(storeOfShift(s)))
        : [];
      const { target, ranked, matched } = pickByTime(all, args.time);
      if ((who || isOpen) && date && dayShifts && !all.length) notes.push({ tone: "warn", text: `No ${isOpen ? "open shift" : `shift for ${who?.firstName}`} on ${day(args.date!)} that you can change here` });
      if (args.time && all.length && !matched) notes.push({ tone: "warn", text: `Nothing at ${args.time.start}–${args.time.end}; pick one below` });
      if (target) fields.push({ label: "Shift", value: `${span(target.startTime, target.endTime)}${storeOfShift(target) ? ` at ${storeOfShift(target)}` : ""}`, state: "ok" });
      else if (all.length > 1) fields.push({ label: "Shift", value: null, state: "missing", hint: "‹time›, or pick below" });
      const whoText = isOpen ? "open" : who ? fullName(who).toLowerCase() : "";
      return {
        title: isOpen ? "Remove an open shift" : who ? `Remove ${who.firstName}'s shift` : "Remove a shift",
        fields,
        notes,
        ready: !!target,
        danger: true,
        runLabel: "Remove shift",
        run: done(() => deleteShift.mutate(target!.id)),
        alt: date ? { label: "Open the day", run: go(`/calendar?view=day&date=${date}`) } : undefined,
        choices:
          personChoices() ??
          ranked
            .filter((s) => s !== target)
            .map((s) => ({
              id: `rm-${s.id}`,
              label: `${s.startTime}–${s.endTime}`,
              sub: storeOfShift(s) ?? undefined,
              group: target ? "Or another shift that day" : "Which shift",
              fill: `${match.verb} ${whoText} ${dayText(args.date!)} ${s.startTime}-${s.endTime}`,
            })),
        next: nextMissing(fields, def.parts),
      };
    }
    case "assign": {
      const fields: PlanField[] = [dayField()];
      const notes = [...leftoverNote];
      const all = date
        ? (dayShifts ?? []).filter(
            (s) => !s.userId && s.status === "AVAILABLE" && s.date.slice(0, 10) === date && (!args.store || storeOfShift(s) === args.store.name) && canEditStore(storeOfShift(s)),
          )
        : [];
      const { target, ranked, matched } = pickByTime(all, args.time);
      if (date && dayShifts && !all.length) notes.push({ tone: "warn", text: `No open shifts on ${day(args.date!)} you can fill here` });
      if (args.time && all.length && !matched) notes.push({ tone: "warn", text: `No open shift at ${args.time.start}–${args.time.end}; pick one below` });
      if (target) fields.push({ label: "Open shift", value: `${span(target.startTime, target.endTime)}${storeOfShift(target) ? ` at ${storeOfShift(target)}` : ""}`, state: "ok" });
      else if (all.length > 1) fields.push({ label: "Open shift", value: null, state: "missing", hint: "‹time›, or pick below" });
      fields.push(personField("To"));
      // Who could take it: based at (or also working at) its store, not on holiday, not on then
      const status = (p: PersonLike, shift: Shift) => {
        if ((dayOff ?? []).some((h) => h.userId === p.id && h.date.slice(0, 10) === date && h.status === "APPROVED")) return { ok: false, text: "On holiday" };
        const clash = theirShifts(p.id).find((s) => overlaps(s, { start: shift.startTime, end: shift.endTime }));
        if (clash) return { ok: false, text: `Clashes ${clash.startTime}–${clash.endTime}` };
        const busy = theirShifts(p.id)[0];
        return { ok: true, text: busy ? `Free then · also on ${busy.startTime}–${busy.endTime}` : "Free" };
      };
      if (target && who) {
        const st = status(who, target);
        if (!st.ok) notes.push({ tone: "warn", text: `${who.firstName}: ${st.text.toLowerCase()}` });
      }
      const give = (shift: Shift, p: PersonLike) =>
        updateShift.mutate(
          { id: shift.id, data: { userId: p.id, status: "ASSIGNED" } },
          {
            onSuccess: () =>
              toast(`${p.firstName} is on ${shift.startTime}–${shift.endTime}`, "success", {
                action: { label: "Undo", onClick: () => updateShift.mutate({ id: shift.id, data: { userId: null, status: "AVAILABLE" } }) },
              }),
          },
        );
      const storeId = target ? data.stores.find((st) => st.name === storeOfShift(target))?.id : undefined;
      const candidates =
        target && !who && !args.person
          ? data.people
              .filter((p) => p.active !== false && (!storeId || p.locationId === storeId || p.workStores?.some((w) => w.locationId === storeId)))
              .map((p) => ({ p, st: status(p, target) }))
              .sort((a, b) => Number(b.st.ok) - Number(a.st.ok) || a.p.firstName.localeCompare(b.p.firstName))
              .slice(0, 8)
          : [];
      if (target && !who && !args.person) notes.push({ tone: "info", text: dayShifts ? "Pick who gets it below, or type “to ‹name›”" : "Checking who's free…" });
      const shiftChoice = (s: Shift, group: string): PlanChoice => ({
        id: `as-${s.id}`,
        label: `${s.startTime}–${s.endTime}`,
        sub: storeOfShift(s) ?? undefined,
        group,
        fill: `${match.verb} ${dayText(args.date!)} ${s.startTime}-${s.endTime} to ${who ? fullName(who).toLowerCase() : ""}`.trimEnd() + (who ? "" : " "),
      });
      return {
        title: who ? `Give an open shift to ${who.firstName}` : "Give an open shift to someone",
        fields,
        notes,
        ready: !!target && !!who,
        runLabel: "Give shift",
        run: done(() => give(target!, who!)),
        alt: { label: "Open shifts to cover", run: go("/manager/shifts-to-cover") },
        choices: personChoices() ?? [
          ...candidates.map(({ p, st }) => ({
            id: `give-${p.id}`,
            label: fullName(p),
            sub: `${st.text}${p.locationId && p.locationId !== storeId ? ` · based at ${data.stores.find((x) => x.id === p.locationId)?.name ?? `another ${term.store}`}` : ""}`,
            person: p,
            group: "Who gets it",
            action: "Give shift",
            run: done(() => give(target!, p)),
          })),
          ...ranked.filter((s) => s !== target).map((s) => shiftChoice(s, target ? "Or another open shift that day" : "Which open shift")),
        ],
        next: nextMissing(fields, def.parts),
      };
    }

    // ---------- Requests ----------
    case "approve":
    case "decline": {
      const approve = def.id === "approve";
      const staffHome = new Map(data.people.map((p) => [p.id, p.locationId ?? null]));
      const bookings = groupHolidays(pending ?? []).filter((b) => b.status === "PENDING" && b.canDecide && allowsId(staffHome.get(b.userId)) && view.inScope(staffHome.get(b.userId)));
      const cross = (crossStore ?? []).filter((r) => allowsId(r.user.locationId ?? staffHome.get(r.user.id)) && view.inScope(r.user.locationId ?? staffHome.get(r.user.id)));
      type Item = { id: string; personId: string; label: string; sub: string; decide: (yes: boolean) => void };
      const items: Item[] = [
        ...bookings.map((b) => ({
          id: `h-${b.key}`,
          personId: b.userId,
          label: `${b.user ? fullName(b.user) : "Someone"}: holiday`,
          sub: b.days > 1 ? `${day(fromDateString(b.start))} – ${day(fromDateString(b.end))} · ${b.days} days` : day(fromDateString(b.start)),
          decide: (yes: boolean) => bookingAction.mutate({ ids: b.ids, action: yes ? "decide-approve" : "decide-reject" }),
        })),
        ...cross.map((r) => ({
          id: `c-${r.id}`,
          personId: r.user.id,
          label: `${fullName(r.user)}: shift at ${r.store ?? `another ${term.store}`}`,
          sub: `${day(fromDateString(r.date.slice(0, 10)))} · ${r.startTime}–${r.endTime}`,
          decide: (yes: boolean) => decideCross.mutate({ id: r.id, approve: yes }),
        })),
      ];
      const chosen = args.everyone ? items : who ? items.filter((i) => i.personId === who.id) : [];
      const fields: PlanField[] = [args.everyone ? { label: "Whose", value: "Everyone's", state: "ok" } : { ...personField("Whose"), ...(!args.person ? { hint: "‹person› or all" } : {}) }];
      if (args.everyone || who) fields.push({ label: "Requests", value: chosen.length ? `${chosen.length} waiting` : "Nothing waiting", state: chosen.length ? "ok" : "bad" });
      return {
        title: `${approve ? "Approve" : "Decline"} ${args.everyone ? "everything waiting" : who ? `${who.firstName}'s requests` : "requests"}`,
        fields,
        notes: leftoverNote,
        ready: chosen.length > 0,
        danger: !approve || chosen.length > 1,
        runLabel: approve ? `Approve ${chosen.length > 1 ? `all ${chosen.length}` : ""}`.trim() : `Decline ${chosen.length > 1 ? `all ${chosen.length}` : ""}`.trim(),
        run: done(() => chosen.forEach((i) => i.decide(approve))),
        alt: { label: "Open requests", run: go("/requests") },
        choices:
          personChoices() ??
          (!args.everyone && !who
            ? items.slice(0, 8).map((i) => ({ id: i.id, label: i.label, sub: i.sub, group: "Waiting", action: approve ? "Approve" : "Decline", run: done(() => i.decide(approve)) }))
            : undefined),
        next: !args.everyone && !who ? "‹person› or all" : undefined,
      };
    }

    // ---------- You ----------
    case "holiday": {
      const s = args.span;
      const days = s ? Math.round((s.to.getTime() - s.from.getTime()) / 86_400_000) + 1 : 0;
      const fields: PlanField[] = [
        s ? { label: "Days", value: days > 1 ? `${day(s.from)} – ${day(s.to)} · ${days} days` : longDay(s.from), state: s.from < fromDateString(today) ? "bad" : "ok", hint: s.from < fromDateString(today) ? "That's in the past" : undefined } : { label: "Days", value: null, state: "missing", hint: "e.g. fri, 22-24 dec, 29 dec for 3 days" },
      ];
      if (args.note) fields.push({ label: "Reason", value: args.note, state: "ok" });
      return {
        title: "Request holiday",
        fields,
        notes: [],
        ready: !!s && fields[0].state === "ok",
        runLabel: days > 1 ? `Request ${days} days` : "Request holiday",
        run: done(() => requestHoliday.mutate({ date: isoDate(s!.from), days, reason: args.note ?? undefined })),
        alt: { label: "Open holidays", run: go("/holidays?request=1") },
        next: s ? undefined : "‹day or days›",
      };
    }
    case "cover": {
      if (args.openShift) {
        return {
          title: "Open shifts are covered by managers",
          fields: [],
          notes: [{ tone: "info", text: `To take an open shift yourself, type “claim ${args.date ? dayText(args.date) : "sat"}”` }],
          ready: false,
          runLabel: "",
          alt: { label: "Open the shift pot", run: go("/shift-pot") },
          choices: [{ id: "cv-claim", label: `claim ${args.date ? dayText(args.date) : ""}`.trim(), sub: "Pick up an open shift", fill: `claim ${args.date ? dayText(args.date) : ""}` }],
        };
      }
      // Staff can't hand a shift to the team themselves: they ask for the day off, tied to the
      // shift, and once their manager approves it the shift opens for others to pick up
      const mine = date ? (dayShifts ?? []).filter((s) => s.userId === me?.id && s.date.slice(0, 10) === date && s.status !== "AVAILABLE") : [];
      const { target, ranked } = pickByTime(mine, args.time);
      const fields: PlanField[] = [dayField()];
      const notes = [...leftoverNote];
      if (date && dayShifts && !mine.length) notes.push({ tone: "warn", text: `You're not on ${day(args.date!)}` });
      const past = !!date && date < today;
      if (target) fields.push({ label: "Your shift", value: `${span(target.startTime, target.endTime)}${storeOfShift(target) ? ` at ${storeOfShift(target)}` : ""}`, state: past ? "bad" : "ok", hint: past ? "That's in the past" : undefined });
      else if (mine.length > 1) fields.push({ label: "Your shift", value: null, state: "missing", hint: "‹time›, or pick below" });
      if (args.note) fields.push({ label: "Reason", value: args.note, state: "ok" });
      const already = date ? (myRequests ?? []).find((r) => r.userId === me?.id && r.date.slice(0, 10) === date && (r.status === "PENDING" || r.status === "APPROVED")) : null;
      if (already) notes.push({ tone: "warn", text: already.status === "APPROVED" ? "You already have this day off" : "You've already asked for this day off; it's waiting for your manager" });
      if (target && !already && !past) notes.push({ tone: "info", text: "Goes to your manager. Once they approve it, the shift opens for others to pick up." });
      return {
        title: "Can't make your shift",
        fields,
        notes,
        ready: !!target && !past && !already,
        runLabel: "Ask for the day off",
        run: done(() => requestHoliday.mutate({ date: date!, days: 1, shiftId: target!.id, reason: args.note ?? undefined })),
        alt: { label: "Open holidays", run: go("/holidays?request=1") },
        choices: ranked
          .filter((s) => s !== target)
          .map((s) => ({ id: `cv-${s.id}`, label: `${s.startTime}–${s.endTime}`, group: target ? "Or your other shift that day" : "Which shift", fill: `${match.verb} ${dayText(args.date!)} ${s.startTime}-${s.endTime}${args.note ? ` "${args.note}"` : ""}` })),
        next: nextMissing(fields, def.parts),
      };
    }
    case "coverOpen": {
      // Managers: tell the store's staff about an open shift so someone picks it up
      const all = date
        ? (dayShifts ?? []).filter(
            (s) => !s.userId && s.status === "AVAILABLE" && s.date.slice(0, 10) === date && (!args.store || storeOfShift(s) === args.store.name) && canEditStore(storeOfShift(s)),
          )
        : [];
      const { target, ranked, matched } = pickByTime(all, args.time);
      const fields: PlanField[] = [dayField()];
      const notes = [...leftoverNote];
      if (date && dayShifts && !all.length) notes.push({ tone: "warn", text: `No open shifts on ${day(args.date!)} you can change here` });
      if (args.time && all.length && !matched) notes.push({ tone: "warn", text: `No open shift at ${args.time.start}–${args.time.end}; pick one below` });
      if (target) fields.push({ label: "Open shift", value: `${span(target.startTime, target.endTime)}${storeOfShift(target) ? ` at ${storeOfShift(target)}` : ""}`, state: "ok" });
      else if (all.length > 1) fields.push({ label: "Open shift", value: null, state: "missing", hint: "‹time›, or pick below" });
      if (target) notes.push({ tone: "info", text: `Sends an alert to ${storeOfShift(target) ?? `the ${term.store}`}'s staff so someone can pick it up` });
      return {
        title: "Ask the team to cover an open shift",
        fields,
        notes,
        ready: !!target && date! >= today,
        runLabel: "Ask the team",
        run: done(() => requestCover.mutate(target!.id)),
        alt: { label: "Open shifts to cover", run: go("/manager/shifts-to-cover") },
        choices: ranked
          .filter((s) => s !== target)
          .map((s) => ({ id: `co-${s.id}`, label: `${s.startTime}–${s.endTime}`, sub: storeOfShift(s) ?? undefined, group: target ? "Or another open shift that day" : "Which open shift", fill: `${match.verb} ${dayText(args.date!)} ${s.startTime}-${s.endTime}` })),
        next: nextMissing(fields, def.parts),
      };
    }
    case "claim": {
      const onDay = (available ?? []).filter((s) => !date || s.date.slice(0, 10) === date);
      const picked = pickByTime(onDay, args.time);
      const target = date ? picked.target : null;
      const list = picked.ranked;
      const fields: PlanField[] = [dayField()];
      const notes = [...leftoverNote];
      if (date && available && !list.length) notes.push({ tone: "warn", text: `No open shifts on ${day(args.date!)}` });
      if (target) fields.push({ label: "Shift", value: `${span(target.startTime, target.endTime)}${storeOfShift(target) ? ` at ${storeOfShift(target)}` : ""}`, state: "ok" });
      return {
        title: "Pick up an open shift",
        fields,
        notes,
        ready: !!target,
        runLabel: "Pick up shift",
        run: done(() => claim.mutate(target!.id)),
        alt: { label: "Open the shift pot", run: go("/shift-pot") },
        choices: list
          .filter((s) => s !== target)
          .slice(0, 8)
          .map((s) => ({
            id: `cl-${s.id}`,
            label: `${day(fromDateString(s.date.slice(0, 10)))} · ${s.startTime}–${s.endTime}`,
            sub: storeOfShift(s) ?? undefined,
            group: target ? "Or another open shift" : "Open shifts",
            action: "Pick up",
            run: done(() => claim.mutate(s.id)),
          })),
        next: nextMissing(fields, def.parts),
      };
    }

    // ---------- Rotas ----------
    case "newRota": {
      const options = data.stores.filter((s) => canEditStoreId(s.id));
      const store = args.store ?? (view.globalStore && canEditStoreId(view.globalStore.id) ? view.globalStore : null) ?? (homeStore && canEditStoreId(homeStore.id) ? homeStore : null) ?? options[0] ?? null;
      const storeOk = !args.store || canEditStoreId(args.store.id);
      // After the store's latest rota, or next Monday
      const latest = data.rotas.filter((r) => r.locationId === store?.id).sort((a, b) => b.endDate.localeCompare(a.endDate))[0];
      const auto = latest && latest.endDate.slice(0, 10) >= today ? addDays(fromDateString(latest.endDate.slice(0, 10)), 1) : addDays(getMonday(new Date()), 7);
      const start = getMonday(args.date ?? auto);
      const storeRotas = data.rotas.filter((r) => r.locationId === store?.id && r.name !== "Additional Shifts");
      const weeksOk = !args.weeks || args.weeks <= MAX_ROTA_WEEKS;
      const weeks = args.weeks && weeksOk ? args.weeks : usualWeeks(storeRotas);
      const end = addDays(start, weeks * 7 - 1);
      const clash = data.rotas.find((r) => r.locationId === store?.id && r.startDate.slice(0, 10) <= toDateString(end) && r.endDate.slice(0, 10) >= toDateString(start));
      const fields: PlanField[] = [
        { label: term.Store, value: store?.name ?? `No ${term.store}`, state: !storeOk ? "bad" : args.store ? "ok" : "auto", hint: storeOk ? undefined : `You can't change this ${term.store} here` },
        { label: "Dates", value: `${day(start)} – ${day(end)}`, state: args.date ? "ok" : "auto", hint: args.date ? undefined : latest ? `after the ${latest.endDate.slice(0, 10) >= today ? "latest" : "last"} rota` : undefined },
        { label: "Length", value: weeksLabel(args.weeks ?? weeks), state: !weeksOk ? "bad" : args.weeks ? "ok" : "auto", hint: !weeksOk ? `Up to ${MAX_ROTA_WEEKS} weeks` : args.weeks ? undefined : "add “4 weeks” to change it" },
      ];
      if (args.name) fields.push({ label: "Name", value: args.name, state: "ok" });
      return {
        title: "Start a new rota",
        fields,
        notes: [...leftoverNote, ...(clash ? [{ tone: "warn" as const, text: `${store?.name ?? `This ${term.store}`} already has a rota for ${day(fromDateString(clash.startDate.slice(0, 10)))} – ${day(fromDateString(clash.endDate.slice(0, 10)))}` }] : [])],
        ready: storeOk && !!store && weeksOk,
        runLabel: "Create rota",
        run: done(() =>
          createRota.mutate(
            { name: args.name ?? undefined, startDate: toDateString(start), endDate: toDateString(end), locationId: store?.id },
            { onSuccess: (r: Rota) => navigate(`/manager/rota-builder?rota=${r.id}`) },
          ),
        ),
        alt: { label: "Open the new rota form", run: go("/manager/rota-builder?new=1") },
      };
    }
    case "publish":
    case "copy": {
      const isCopy = def.id === "copy";
      const pool = data.rotas
        .filter((r) => (isCopy || r.status === "DRAFT") && canEditStoreId(r.locationId) && view.inScope(r.locationId))
        .filter((r) => !args.store || r.locationId === args.store.id)
        .filter((r) => !args.name || (r.name ?? "").toLowerCase().includes(args.name.toLowerCase()));
      const covering = args.date ? pool.filter((r) => r.startDate.slice(0, 10) <= date! && r.endDate.slice(0, 10) >= date!) : pool;
      const sorted = [...covering].sort((a, b) =>
        isCopy ? b.startDate.localeCompare(a.startDate) : (a.endDate.slice(0, 10) >= today ? 0 : 1) - (b.endDate.slice(0, 10) >= today ? 0 : 1) || a.startDate.localeCompare(b.startDate),
      );
      const rota = sorted[0] ?? null;
      const rotaLabel = (r: Rota) => `${r.name ? `${r.name} · ` : ""}${day(fromDateString(r.startDate.slice(0, 10)))} – ${day(fromDateString(r.endDate.slice(0, 10)))}${r.location ? ` · ${r.location.name}` : ""}`;
      const fields: PlanField[] = [
        rota
          ? { label: "Rota", value: rotaLabel(rota), state: args.date || args.store || args.name ? "ok" : "auto", hint: sorted.length > 1 ? `${sorted.length - 1} more match` : undefined }
          : { label: "Rota", value: null, state: "bad", hint: isCopy ? "No rota to copy" : "No draft rota to publish" },
      ];
      if (!isCopy) {
        return {
          title: "Publish a rota",
          fields,
          notes: [...leftoverNote, { tone: "info", text: "You'll see a summary and checks before it goes out" }],
          ready: !!rota,
          runLabel: "Review and publish",
          run: go(`/manager/rota-builder?rota=${rota?.id}&publish=1`),
          alt: rota ? { label: "Open the rota", run: go(`/manager/rota-builder?rota=${rota.id}`) } : undefined,
          choices: sorted.length > 1 ? sorted.slice(0, 6).map((r) => ({ id: `pr-${r.id}`, label: rotaLabel(r), group: "Drafts", action: "Review and publish", run: go(`/manager/rota-builder?rota=${r.id}&publish=1`) })) : undefined,
        };
      }
      const target = rota ? getMonday(args.toDate ?? addDays(fromDateString(rota.endDate.slice(0, 10)), 1)) : null;
      // The copy is as long as the original
      const targetEnd = rota && target ? addDays(target, rotaWeeks(rota) * 7 - 1) : null;
      if (target && targetEnd) fields.push({ label: "To", value: `${day(target)} – ${day(targetEnd)}`, state: args.toDate ? "ok" : "auto", hint: args.toDate ? undefined : "the weeks straight after" });
      const clash = rota && target && targetEnd ? data.rotas.find((r) => r.locationId === rota.locationId && r.startDate.slice(0, 10) <= toDateString(targetEnd) && r.endDate.slice(0, 10) >= toDateString(target)) : null;
      return {
        title: "Copy a rota",
        fields,
        notes: [...leftoverNote, ...(clash ? [{ tone: "warn" as const, text: `There's already a rota for those weeks (${rotaLabel(clash)})` }] : [])],
        ready: !!rota && !!target,
        runLabel: "Copy rota",
        run: done(() =>
          copyRota.mutate({ id: rota!.id, newStartDate: toDateString(target!) }, { onSuccess: (r: { id?: string }) => r?.id && navigate(`/manager/rota-builder?rota=${r.id}`) }),
        ),
        next: args.toDate ? undefined : "to ‹week›",
      };
    }

    // ---------- Answers ----------
    case "hours": {
      const p = period!;
      const fields: PlanField[] = [
        { label: "Who", value: asTeam ? (who ? fullName(who) : view.store?.name ?? view.label) : "You", state: who || !asTeam ? "ok" : "auto" },
        { label: "When", value: `${day(p.from)} – ${day(p.to)}`, state: args.period ? "ok" : "auto", hint: args.period ? undefined : "add a month, “last week” or dates" },
      ];
      let answer: string[] | undefined;
      if (asTeam && report) {
        if (who) {
          const row = report.find((r) => r.id === who.id);
          answer = row
            ? [`${fullName(who)}: ${row.totalHours}h`, `${row.totalShifts} shifts · ${row.rotaHours}h on rotas · ${row.extraHours}h additional`]
            : [`${fullName(who)}: no hours`, `Nothing worked ${p.label}`];
        } else {
          const total = Math.round(report.reduce((n, r) => n + r.totalHours, 0) * 100) / 100;
          const shifts = report.reduce((n, r) => n + r.totalShifts, 0);
          const people = report.filter((r) => r.totalHours > 0).length;
          answer = [`${total}h`, `${shifts} shifts · ${people} ${people === 1 ? "person" : "people"}`];
        }
      } else if (!asTeam && myRange) {
        const mine = myRange.filter((s) => s.status !== "AVAILABLE");
        const mins = mine.reduce((n, s) => n + minutesBetween(s.startTime, s.endTime), 0);
        answer = [formatLength(mins), `${mine.length} shifts`];
      }
      return {
        title: "Hours",
        fields,
        notes: leftoverNote,
        ready: true,
        runLabel: asTeam ? "Open reports" : "Open my shifts",
        run: go(asTeam ? `/manager/reports?from=${from}&to=${to}` : "/my-shifts"),
        answer: answer ?? ["…"],
        choices: personChoices(),
      };
    }
    case "on":
    case "off": {
      const d = args.date ?? fromDateString(today);
      const ds = isoDate(d);
      const list =
        def.id === "on"
          ? (dayShifts ?? []).filter((s) => s.date.slice(0, 10) === ds && s.status !== "AVAILABLE" && s.userId && s.crossStoreStatus !== "PENDING" && view.inScopeName(storeOfShift(s)))
          : [];
      const away = def.id === "off" ? (dayOff ?? []).filter((h) => h.date.slice(0, 10) === ds && h.status === "APPROVED") : [];
      const people = new Map(data.people.map((p) => [p.id, p]));
      const lines =
        def.id === "on"
          ? list
              .sort((a, b) => a.startTime.localeCompare(b.startTime))
              .map((s) => `${s.user ? s.user.firstName : (people.get(s.userId!)?.firstName ?? "Someone")} ${s.startTime}–${s.endTime}${data.stores.length > 1 && !view.store && storeOfShift(s) ? ` · ${storeOfShift(s)}` : ""}`)
          : away.map((h) => `${h.user ? fullName(h.user) : people.get(h.userId) ? fullName(people.get(h.userId)!) : "Someone"}${h.reason ? ` · ${h.reason}` : ""}`);
      const ready = def.id === "on" ? !!dayShifts : !!dayOff;
      return {
        title: def.id === "on" ? `Working ${day(d)}` : `On holiday ${day(d)}`,
        fields: [{ label: "Day", value: longDay(d), state: args.date ? "ok" : "auto" }],
        notes: leftoverNote,
        ready: true,
        runLabel: "Open the day",
        run: go(`/calendar?view=day&date=${ds}`),
        answer: ready ? (lines.length ? [`${lines.length} ${def.id === "on" ? (lines.length === 1 ? "person" : "people") : "off"}`, ...lines.slice(0, 8), ...(lines.length > 8 ? [`and ${lines.length - 8} more`] : [])] : [def.id === "on" ? "No one's on" : "No one's off"]) : ["…"],
      };
    }
    case "next": {
      const subject = nextFor ?? me;
      const now = new Date();
      const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const nextShift = (upcoming ?? [])
        .filter((s) => s.userId === subject?.id && s.status !== "AVAILABLE" && (s.date.slice(0, 10) > today || s.endTime > nowTime))
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))[0];
      const when = nextShift ? fromDateString(nextShift.date.slice(0, 10)) : null;
      const inDays = when ? Math.round((when.getTime() - fromDateString(today).getTime()) / 86_400_000) : 0;
      return {
        title: nextFor ? `${nextFor.firstName}'s next shift` : "Your next shift",
        fields: [{ label: "Who", value: subject ? (nextFor ? fullName(subject) : "You") : null, state: "ok" }],
        notes: leftoverNote,
        ready: true,
        runLabel: "Open the day",
        run: go(nextShift ? `/calendar?view=day&date=${nextShift.date.slice(0, 10)}` : "/calendar"),
        answer: !upcoming
          ? ["…"]
          : nextShift
            ? [`${longDay(when!)} · ${nextShift.startTime}–${nextShift.endTime}`, `${inDays === 0 ? "Today" : inDays === 1 ? "Tomorrow" : `In ${inDays} days`}${storeOfShift(nextShift) ? ` · ${storeOfShift(nextShift)}` : ""}`]
            : ["Nothing in the next 6 weeks"],
        choices: personChoices(),
      };
    }

    // ---------- Stores ----------
    case "store":
    case "tab": {
      const s = args.store;
      const elsewhere = !!s && view.lockedElsewhere.has(s.id);
      const blocked = !!view.locked && def.id === "store";
      const fields: PlanField[] = [
        args.allStores ? { label: term.Store, value: `All ${term.stores}`, state: "ok" } : s ? { label: term.Store, value: s.name, state: elsewhere ? "bad" : "ok", hint: elsewhere ? "Open in another tab" : undefined } : { label: term.Store, value: null, state: "missing" },
      ];
      return {
        title: def.id === "store" ? `Switch this tab's ${term.store}` : `Open ${term.aStore} in its own tab`,
        fields,
        notes: [...leftoverNote, ...(blocked ? [{ tone: "warn" as const, text: `This tab works only on its own ${term.store}` }] : [])],
        ready: !blocked && !elsewhere && (args.allStores || !!s),
        runLabel: def.id === "store" ? "Switch" : "Open tab",
        run: done(() => (def.id === "store" ? view.setGlobalStore(args.allStores ? null : s!.id) : view.popOut(s!.id))),
        next: s || args.allStores ? undefined : def.id === "store" ? `‹${term.store}› or all` : `‹${term.store}›`,
        choices:
          !s && !args.allStores
            ? data.stores.filter((st) => !view.lockedElsewhere.has(st.id)).map((st) => ({ id: `st-${st.id}`, label: st.name, fill: `${match.verb} ${st.name.toLowerCase()}` }))
            : undefined,
      };
    }

    // ---------- People ----------
    case "disable":
    case "enable":
    case "reset":
    case "edit": {
      if (def.id === "edit" && args.template) {
        const t = args.template;
        return {
          title: `Edit the ${t.name} template`,
          fields: [{ label: "Template", value: `${t.name} · ${t.startTime}–${t.endTime}`, state: "ok" }],
          notes: [],
          ready: true,
          runLabel: "Edit template",
          run: go(`/manager/shift-templates?edit=${t.id}`),
        };
      }
      const p = who;
      const can = !!p && canEditStoreId(p.locationId ?? null);
      const fields = [personField()];
      const notes = [...leftoverNote];
      if (p && !can) notes.push({ tone: "warn", text: `You can't change ${p.firstName} here` });
      if (p && def.id === "disable" && p.active === false) notes.push({ tone: "info", text: `${p.firstName} is already deactivated` });
      if (p && def.id === "enable" && p.active !== false) notes.push({ tone: "info", text: `${p.firstName} is already active` });
      const label = { disable: "Deactivate", enable: "Reactivate", reset: "Reset password for", edit: "Edit" }[def.id];
      return {
        title: p ? `${label} ${p.firstName}` : def.label,
        fields,
        notes,
        ready: can && !(def.id === "disable" && p?.active === false) && !(def.id === "enable" && p?.active !== false),
        danger: def.id === "disable",
        runLabel: label,
        run:
          def.id === "disable"
            ? done(() => disable.mutate(p!.id, { onSuccess: () => toast(`${p!.firstName} deactivated`, "success", { action: { label: "Undo", onClick: () => enable.mutate(p!.id) } }) }))
            : def.id === "enable"
              ? done(() => enable.mutate(p!.id))
              : go(def.id === "reset" ? `/manager/employees?reset=${p?.id}` : `/manager/employees?person=${p?.id}`),
        choices: personChoices(),
        next: nextMissing(fields, def.parts),
      };
    }
    case "newPerson": {
      const [first, ...last] = (args.name ?? "").split(" ").filter(Boolean);
      const qs = new URLSearchParams({ add: "1", ...(first ? { first } : {}), ...(last.length ? { last: last.join(" ") } : {}), ...(args.email ? { email: args.email } : {}) });
      return {
        title: "Add an employee",
        fields: [
          { label: "Name", value: args.name ?? null, state: args.name ? "ok" : "auto", hint: args.name ? undefined : "fill in on the form" },
          { label: "Email", value: args.email ?? null, state: args.email ? "ok" : "auto" },
        ],
        notes: [{ tone: "info", text: "Opens the form with this filled in" }],
        ready: true,
        runLabel: "Open the form",
        run: go(`/manager/employees?${qs}`),
      };
    }
    case "newTemplate": {
      const store = args.store;
      const storeOk = !store || canEditStoreId(store.id);
      const fields: PlanField[] = [
        args.name ? { label: "Name", value: args.name, state: "ok" } : { label: "Name", value: null, state: "missing" },
        timeField(),
        { label: term.Store, value: store?.name ?? `Every ${term.store}`, state: !storeOk ? "bad" : store ? "ok" : "auto", hint: storeOk ? undefined : `You can't change this ${term.store} here` },
      ];
      const everyStoreOk = !!store || (perms.isOwner && canEditStoreId(null));
      if (!everyStoreOk && !store) fields[2] = { label: term.Store, value: null, state: "missing", hint: `add “at ‹${term.store}›”` };
      return {
        title: "Make a shift template",
        fields,
        notes: leftoverNote,
        ready: !!args.name && !!args.time && storeOk && everyStoreOk,
        runLabel: "Create template",
        run: done(() => createTemplate.mutate({ name: args.name!, startTime: args.time!.start, endTime: args.time!.end, locationId: store?.id ?? null, notes: null })),
        alt: { label: "Open templates", run: go("/manager/shift-templates") },
        next: nextMissing(fields, ["‹name›", "‹time›", `at ‹${term.store}›`]),
      };
    }

    // ---------- App ----------
    case "go": {
      const access = { isOwner: me?.role === "OWNER", isManager, isAssistantManager: perms.isAssistantManager, isSystemAdmin: me?.role === "SYSTEM_ADMIN" };
      const screens = allNavItems(access);
      const hits = args.name ? screens.filter((i) => matchesWords(i.label, args.name!)) : [];
      const target = hits[0];
      return {
        title: "Go to a screen",
        fields: [target ? { label: "Screen", value: target.label, state: "ok" } : { label: "Screen", value: null, state: args.name ? "bad" : "missing", hint: args.name ? `No screen called “${args.name}”` : undefined }],
        notes: [],
        ready: !!target,
        runLabel: "Go",
        run: target ? go(target.to) : undefined,
        choices: (args.name ? hits.slice(1) : screens).slice(0, 8).map((i) => ({ id: `go-${i.to}`, label: i.label, run: go(i.to) })),
        next: target ? undefined : "‹screen›",
      };
    }
    case "theme": {
      return {
        title: "Change the look",
        fields: [args.theme ? { label: "Look", value: args.theme[0].toUpperCase() + args.theme.slice(1), state: "ok" } : { label: "Look", value: null, state: "missing" }],
        notes: [],
        ready: !!args.theme,
        runLabel: "Change",
        run: done(() => setTheme(args.theme!)),
        choices: args.theme ? undefined : (["dark", "light", "system"] as const).map((t) => ({ id: `th-${t}`, label: t[0].toUpperCase() + t.slice(1), fill: `${match.verb} ${t}` })),
        next: args.theme ? undefined : "dark, light or system",
      };
    }
    case "export": {
      const p = period!;
      const fmt = args.format ?? "pdf";
      const store = args.store ? { id: args.store.id, name: args.store.name } : view.storeParam ? { id: view.storeParam, name: view.label } : undefined;
      return {
        title: "Download an hours report",
        fields: [
          { label: "When", value: `${day(p.from)} – ${day(p.to)}`, state: args.period ? "ok" : "auto", hint: args.period ? undefined : "add a month or “last week”" },
          { label: term.Stores, value: store?.name ?? `All ${term.stores}`, state: args.store ? "ok" : "auto" },
          { label: "File", value: fmt.toUpperCase(), state: args.format ? "ok" : "auto" },
        ],
        notes: leftoverNote,
        ready: true,
        runLabel: `Download ${fmt.toUpperCase()}`,
        run: done(() => (fmt === "pdf" ? dashboardApi.exportPDF(from!, to!, store) : dashboardApi.exportCSV(from!, to!, store)).catch(() => toast("Couldn't download the report", "error"))),
      };
    }
    case "readAll":
      return { title: "Mark all notifications read", fields: [], notes: [], ready: true, runLabel: "Mark read", run: done(() => markAllRead.mutate()) };
  }
  return null;
}

// Hours default to this week, exports to this month
function thisWeekOrMonth(kind: string) {
  const now = new Date();
  if (kind === "export") {
    const from = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from, to: new Date(now.getFullYear(), now.getMonth() + 1, 0), label: "this month" };
  }
  const mon = getMonday(now);
  return { from: mon, to: addDays(mon, 6), label: "this week" };
}

export { day as dayLabel, fullName };
