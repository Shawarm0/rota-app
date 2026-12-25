import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Mail, Phone, Plus, Sun, Users } from "lucide-react";
import clsx from "clsx";
import { Modal } from "../ui/Modal";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { AdditionalShiftModal } from "../shifts/AdditionalShiftModal";
import { useOverlays } from "../../lib/overlays";
import { useUsers } from "../../hooks/useUsers";
import { useApprovedHolidays } from "../../hooks/useHolidays";
import { usePermissions } from "../../hooks/usePermissions";
import * as shiftApi from "../../api/shift.api";
import { groupHolidays } from "../../lib/holidayGroups";
import { addDays, formatDayRange, formatRange, getMonday, isSameDay, toDateString } from "../../lib/dateUtils";
import { formatDuration, shiftHours } from "../../lib/time";
import { dialable } from "../../lib/phone";
import { roleLabel } from "../../lib/navigation";
import { STAFF_ROLES } from "../../types";
import { term } from "../../lib/terms";

// A person at a glance from anywhere: contact details, their week and their holidays
export function PersonPanel() {
  const personId = useOverlays((s) => s.personId);
  const close = useOverlays((s) => s.closePerson);
  const { canManageStaff } = usePermissions();
  const { data: people } = useUsers(STAFF_ROLES);
  const [weekStart, setWeekStart] = useState(() => getMonday(new Date()));
  const [adding, setAdding] = useState(false);
  const person = people?.find((p) => p.id === personId);
  // Phones open the person's own page instead of this panel
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  useEffect(() => {
    if (isDesktop || !personId || !canManageStaff) return;
    close();
    navigate(`/manager/employees/${personId}`);
  }, [isDesktop, personId, canManageStaff, close, navigate]);
  const open = !!personId && canManageStaff && isDesktop;

  const from = toDateString(weekStart);
  const to = toDateString(addDays(weekStart, 6));
  const { data: weekShifts, isLoading } = useQuery({
    queryKey: ["allShifts", from, to, ""],
    queryFn: () => shiftApi.getAllShifts(from, to),
    enabled: open,
  });
  const today = toDateString(new Date());
  const later = toDateString(addDays(new Date(), 120));
  const { data: holidays } = useApprovedHolidays(today, later, open);

  const theirs = (weekShifts ?? []).filter((s) => s.userId === personId && s.crossStoreStatus !== "PENDING");
  const hours = theirs.reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const off = groupHolidays((holidays ?? []).filter((h) => h.userId === personId)).slice(0, 4);

  return (
    <>
      <Modal open={open && !adding} onClose={close} variant="panel" title={person ? `${person.firstName} ${person.lastName}` : "Person"}>
        {!person ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3.5">
              <Avatar userId={person.id} firstName={person.firstName} lastName={person.lastName} size="lg" className="h-14 w-14 text-base" />
              <div className="min-w-0">
                <p className="text-sm font-medium">{roleLabel(person.role, !!person.isAssistantManager)}</p>
                <p className="truncate text-[13px] text-fg-3">
                  {[person.location?.name, person.category?.name].filter(Boolean).join(" · ") || `No ${term.store}`}
                  {person.active === false && " · Deactivated"}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <a href={`mailto:${person.email}`} className="flex min-w-0 items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-[13px] hover:bg-canvas">
                <Mail className="h-4 w-4 flex-shrink-0 text-fg-3" />
                <span className="truncate">{person.email}</span>
              </a>
              {person.phone ? (
                <a href={`tel:${dialable(person.phone)}`} className="flex min-w-0 items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-[13px] hover:bg-canvas">
                  <Phone className="h-4 w-4 flex-shrink-0 text-fg-3" />
                  <span className="tnum truncate">{person.phone}</span>
                </a>
              ) : (
                <span className="flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2.5 text-[13px] text-fg-3">
                  <Phone className="h-4 w-4" /> No phone yet
                </span>
              )}
            </div>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[13px] font-semibold">
                  {isSameDay(weekStart, getMonday(new Date())) ? "This week" : formatRange(weekStart, addDays(weekStart, 6))}
                  <span className="tnum ml-2 font-normal text-fg-3">{formatDuration(hours)}</span>
                </h3>
                <div className="flex">
                  <button type="button" aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))} className="flex h-7 w-7 items-center justify-center rounded-lg text-fg-2 hover:bg-line-soft">
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button type="button" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))} className="flex h-7 w-7 items-center justify-center rounded-lg text-fg-2 hover:bg-line-soft">
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <ul className="tnum divide-y divide-line-soft overflow-hidden rounded-xl border border-line">
                {days.map((d) => {
                  const ds = toDateString(d);
                  const on = theirs.filter((s) => s.date.slice(0, 10) === ds);
                  const isOff = (holidays ?? []).some((h) => h.userId === personId && h.status === "APPROVED" && h.date.slice(0, 10) === ds);
                  return (
                    <li key={ds} className={clsx("flex items-center gap-3 px-3 py-2 text-[13px]", isSameDay(d, new Date()) && "bg-iris-soft/40")}>
                      <span className="w-14 flex-shrink-0 text-fg-3">{d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {isLoading ? (
                          <Skeleton className="h-3 w-24" />
                        ) : isOff ? (
                          <span className="font-medium text-bad">Holiday</span>
                        ) : on.length ? (
                          on.map((s) => `${s.startTime}–${s.endTime}${s.location ? ` · ${s.location}` : ""}`).join(", ")
                        ) : (
                          <span className="text-fg-3">Off</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section>
              <h3 className="mb-2 text-[13px] font-semibold">Holidays coming up</h3>
              {off.length ? (
                <ul className="space-y-1.5">
                  {off.map((b) => (
                    <li key={b.key} className="tnum flex items-center gap-2 text-[13px]">
                      <Sun className={clsx("h-4 w-4", b.status === "PENDING" ? "text-warn" : "text-ok")} />
                      {formatDayRange(b.start, b.end)}
                      {b.status === "PENDING" && <span className="rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">Requested</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-fg-3">None booked</p>
              )}
            </section>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" /> Add a shift
              </Button>
              <Link to={`/manager/employees?person=${person.id}`} onClick={close} className="inline-flex h-[38px] items-center justify-center gap-2 rounded-control border border-line-strong bg-white text-sm font-medium hover:bg-canvas">
                <Users className="h-4 w-4" /> In Employees
              </Link>
            </div>
          </div>
        )}
      </Modal>
      <AdditionalShiftModal open={open && adding} onClose={() => setAdding(false)} defaultUserId={person?.id} />
    </>
  );
}
