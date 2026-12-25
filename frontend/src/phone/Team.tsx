import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, ChevronLeft, ChevronRight, ImageOff, KeyRound, Mail, MessageSquare, Phone, Plus, Sun, UserCheck, UserX, Users } from "lucide-react";
import clsx from "clsx";
import { PhonePage, BarButton, Group, Row, SearchField, PhoneEmpty, PhoneLoading, Pill } from "./ui";
import { Avatar } from "../components/ui/Avatar";
import { StorePicker } from "../components/layout/StorePicker";
import { HoldMenu } from "./HoldMenu";
import { useOverlays } from "../lib/overlays";
import { useFeatures } from "../hooks/useFeatures";
import { useApprovedHolidays } from "../hooks/useHolidays";
import { usePayRates, useTeamAvailability } from "../hooks/useTime";
import * as shiftApi from "../api/shift.api";
import { groupHolidays } from "../lib/holidayGroups";
import { WEEKDAYS } from "../lib/availabilityRules";
import { poundsExact } from "../lib/money";
import { addDays, formatDayRange, formatRange, getMonday, isSameDay, toDateString } from "../lib/dateUtils";
import { formatDuration, shiftHours } from "../lib/time";
import { dialable } from "../lib/phone";
import { roleLabel } from "../lib/navigation";
import { term } from "../lib/terms";
import type { User } from "../types";

export interface TeamGroup {
  key: string;
  name: string;
  color?: string;
  users: User[];
}

interface PhoneTeamProps {
  groups: TeamGroup[];
  showHeadings: boolean;
  total: number;
  loading: boolean;
  filtering: boolean;
  search: string;
  onSearch: (v: string) => void;
  onAdd: () => void;
}

// The team as a list, like Contacts: search, then people by role, each opening their own page
export function PhoneTeam({ groups, showHeadings, total, loading, filtering, search, onSearch, onAdd }: PhoneTeamProps) {
  const openAddShift = useOverlays((o) => o.openAddShift);
  return (
    <PhonePage
      title="Team"
      subtitle={`${total} ${total === 1 ? "person" : "people"}`}
      right={
        <BarButton label="Add someone" onClick={onAdd}>
          <Plus />
        </BarButton>
      }
      header={
        <div className="flex flex-col gap-3">
          <SearchField value={search} onChange={onSearch} placeholder="Search" label="Search the team" />
          <StorePicker screen="employees" className="self-start" />
        </div>
      }
    >
      {loading ? (
        <PhoneLoading rows={6} />
      ) : !groups.length ? (
        <PhoneEmpty icon={Users} title={filtering ? "No matches" : "No one yet"}>
          {filtering ? "No one matches your search." : "Tap + to add your first person."}
        </PhoneEmpty>
      ) : (
        groups.map((g) => (
          <Group
            key={g.key || "none"}
            header={
              showHeadings ? (
                <span className="flex items-center gap-1.5">
                  {g.color && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: g.color }} />}
                  {g.name}
                  <span className="tnum ml-auto">{g.users.length}</span>
                </span>
              ) : undefined
            }
          >
            {g.users.map((u) => (
              <HoldMenu
                key={u.id}
                label={`${u.firstName} ${u.lastName}`}
                items={[
                  { label: "Call", icon: Phone, hidden: !u.phone, onSelect: () => (window.location.href = `tel:${dialable(u.phone)}`) },
                  { label: "Message", icon: MessageSquare, hidden: !u.phone, onSelect: () => (window.location.href = `sms:${dialable(u.phone)}`) },
                  { label: "Email", icon: Mail, onSelect: () => (window.location.href = `mailto:${u.email}`) },
                  { label: "Add a shift", icon: CalendarPlus, hidden: u.active === false, onSelect: () => openAddShift({ userId: u.id }) },
                ]}
              >
                <Row
                  to={`/manager/employees/${u.id}`}
                  leading={<Avatar userId={u.id} firstName={u.firstName} lastName={u.lastName} size="lg" className={u.active === false ? "opacity-50" : undefined} />}
                  title={`${u.firstName} ${u.lastName}`}
                  subtitle={u.role === "MANAGER" ? `${term.Store} manager` : u.isAssistantManager ? "Assistant manager" : (u.location?.name ?? undefined)}
                  value={u.active === false ? <Pill tone="bad">Deactivated</Pill> : undefined}
                />
              </HoldMenu>
            ))}
          </Group>
        ))
      )}
    </PhonePage>
  );
}

const PERIOD = { WEEK: "a week", MONTH: "a month", YEAR: "a year" } as const;

interface PhonePersonProps {
  person: User | undefined;
  loading: boolean;
  canEdit: boolean;
  isOwner: boolean;
  canRemovePhoto: boolean;
  alsoWorksAt?: string;
  onEdit: () => void;
  onReset: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
  onRemovePhoto: () => void;
}

// One person, laid out like a contact: call, message and email across the top, then their week,
// holidays, usual availability and pay, and what a manager can change
export function PhonePerson({ person, loading, canEdit, isOwner, canRemovePhoto, alsoWorksAt, onEdit, onReset, onDeactivate, onReactivate, onRemovePhoto }: PhonePersonProps) {
  const { has } = useFeatures();
  const openAddShift = useOverlays((o) => o.openAddShift);
  const [weekStart, setWeekStart] = useState(() => getMonday(new Date()));
  const id = person?.id;
  const from = toDateString(weekStart);
  const to = toDateString(addDays(weekStart, 6));
  const { data: weekShifts, isLoading } = useQuery({ queryKey: ["allShifts", from, to, ""], queryFn: () => shiftApi.getAllShifts(from, to), enabled: !!id });
  const today = toDateString(new Date());
  const later = toDateString(addDays(new Date(), 120));
  const { data: holidays } = useApprovedHolidays(today, later, !!id);
  // The server gives availability for up to 100 days at a time
  const { data: rules } = useTeamAvailability(today, toDateString(addDays(new Date(), 90)), !!id);
  const { data: rates } = usePayRates(isOwner && !!id);
  const back = { to: "/manager/employees", label: "Team" };

  if (!person) {
    return (
      <PhonePage title="Person" large={false} back={back}>
        {loading ? (
          <PhoneLoading rows={4} />
        ) : (
          <PhoneEmpty icon={Users} title="Not found">
            They may have been removed, or work at a {term.store} you can't see.
          </PhoneEmpty>
        )}
      </PhonePage>
    );
  }

  const theirs = (weekShifts ?? []).filter((s) => s.userId === id && s.crossStoreStatus !== "PENDING");
  const hours = theirs.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const off = groupHolidays((holidays ?? []).filter((h) => h.userId === id)).slice(0, 4);
  const weekly = (rules ?? []).filter((r) => r.userId === id && r.dayOfWeek !== null).sort((a, b) => a.dayOfWeek! - b.dayOfWeek!);
  const current = rates?.find((r) => r.userId === id)?.rates.find((r) => r.effectiveFrom.slice(0, 10) <= today);
  const pay = current ? (current.salaryPence != null && current.salaryPeriod ? `${poundsExact(current.salaryPence)} ${PERIOD[current.salaryPeriod]}` : `${poundsExact(current.pencePerHour ?? 0)} an hour`) : "Not set";
  const tel = dialable(person.phone);
  const action = "flex flex-1 flex-col items-center gap-1 rounded-[12px] bg-white py-2.5 text-[12px] font-medium text-iris active:bg-line-soft";
  const disabledAction = "flex flex-1 flex-col items-center gap-1 rounded-[12px] bg-white py-2.5 text-[12px] font-medium text-fg-3/60";

  return (
    <PhonePage
      title={`${person.firstName} ${person.lastName}`}
      back={back}
      right={canEdit ? <BarButton onClick={onEdit}>Edit</BarButton> : undefined}
      hero={
      <div className="flex flex-col items-center pb-5 text-center">
        <Avatar userId={person.id} firstName={person.firstName} lastName={person.lastName} size="lg" className={clsx("!h-20 !w-20 text-2xl", person.active === false && "opacity-50")} />
        <h1 className="mt-3 text-[24px] font-bold leading-7 tracking-[-0.01em]">
          {person.firstName} {person.lastName}
        </h1>
        <p className="mt-0.5 text-[15px] text-fg-3">
          {[roleLabel(person.role, !!person.isAssistantManager), person.location?.name, person.category?.name].filter(Boolean).join(" · ")}
        </p>
        {alsoWorksAt && <p className="text-[13px] text-iris">Also works at {alsoWorksAt}</p>}
        {person.active === false && (
          <span className="mt-2">
            <Pill tone="bad">Deactivated</Pill>
          </span>
        )}
      </div>
      }
    >
      <div className="mb-6 flex gap-2">
        {tel ? (
          <a href={`tel:${tel}`} className={action}>
            <Phone className="h-5 w-5" /> Call
          </a>
        ) : (
          <span className={disabledAction} aria-label="No phone number">
            <Phone className="h-5 w-5" /> Call
          </span>
        )}
        {tel ? (
          <a href={`sms:${tel}`} className={action}>
            <MessageSquare className="h-5 w-5" /> Message
          </a>
        ) : (
          <span className={disabledAction} aria-label="No phone number">
            <MessageSquare className="h-5 w-5" /> Message
          </span>
        )}
        <a href={`mailto:${person.email}`} className={action}>
          <Mail className="h-5 w-5" /> Email
        </a>
        <button type="button" onClick={() => openAddShift({ userId: person.id })} className={action}>
          <CalendarPlus className="h-5 w-5" /> Shift
        </button>
      </div>

      <Group>
        <Row title="Email" value={<span className="block max-w-[14rem] truncate">{person.email}</span>} />
        <Row title="Phone" value={person.phone ?? "Not added"} />
      </Group>

      <section className="mb-6">
        <div className="flex items-center justify-between px-4 pb-1.5">
          <h2 className="text-[13px] font-medium text-fg-3">
            {isSameDay(weekStart, getMonday(new Date())) ? "This week" : formatRange(weekStart, addDays(weekStart, 6))}
            <span className="tnum"> · {formatDuration(hours)}</span>
          </h2>
          <span className="-mr-2 flex">
            <button type="button" aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))} className="flex h-8 w-8 items-center justify-center text-iris">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))} className="flex h-8 w-8 items-center justify-center text-iris">
              <ChevronRight className="h-5 w-5" />
            </button>
          </span>
        </div>
        <div className="tnum divide-y divide-line-soft overflow-hidden rounded-card bg-white">
          {days.map((d) => {
            const ds = toDateString(d);
            const on = theirs.filter((s) => s.date.slice(0, 10) === ds);
            const isOff = (holidays ?? []).some((h) => h.userId === id && h.status === "APPROVED" && h.date.slice(0, 10) === ds);
            return (
              <div key={ds} className={clsx("flex min-h-[44px] items-center gap-3 px-4 py-2 text-[15px]", isSameDay(d, new Date()) && "bg-iris-soft/40")}>
                <span className="w-16 flex-shrink-0 text-fg-3">{d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })}</span>
                <span className="min-w-0 flex-1 truncate text-right">
                  {isLoading ? (
                    <span className="inline-block h-3 w-20 animate-pulse rounded bg-line-soft" />
                  ) : isOff ? (
                    <span className="font-medium text-bad">Holiday</span>
                  ) : on.length ? (
                    on.map((s) => `${s.startTime}–${s.endTime}`).join(", ")
                  ) : (
                    <span className="text-fg-3">Off</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <Group header="Holidays coming up">
        {off.length ? (
          off.map((b) => (
            <Row
              key={b.key}
              icon={Sun}
              title={formatDayRange(b.start, b.end)}
              value={b.status === "PENDING" ? <Pill tone="warn">Requested</Pill> : b.days > 1 ? `${b.days} days` : undefined}
              to={`/holidays/${b.key}`}
            />
          ))
        ) : (
          <Row title="None booked" className="text-fg-3" />
        )}
      </Group>

      {has("AVAILABILITY") && (
        <Group header="Usual week">
          {weekly.length ? (
            weekly.map((r) => <Row key={r.id} title={WEEKDAYS[r.dayOfWeek!]} value={r.kind === "UNAVAILABLE" ? "Not available" : `Only ${r.startTime} – ${r.endTime}`} />)
          ) : (
            <Row title="Any time" />
          )}
        </Group>
      )}

      {isOwner && has("TIMESHEETS", "WAGES") && (
        <Group header="Pay" footer={canEdit ? "Change pay under Edit." : undefined}>
          <Row title="Current pay" value={pay} onClick={canEdit ? onEdit : undefined} />
        </Group>
      )}

      {canEdit && (
        <Group>
          <Row icon={KeyRound} title="Reset password" onClick={onReset} chevron />
          {canRemovePhoto && <Row icon={ImageOff} title="Remove profile picture" onClick={onRemovePhoto} />}
          {person.active !== false ? (
            <Row icon={UserX} title="Deactivate" tone="danger" onClick={onDeactivate} />
          ) : (
            <Row icon={UserCheck} title="Reactivate" tone="accent" onClick={onReactivate} />
          )}
        </Group>
      )}
    </PhonePage>
  );
}
