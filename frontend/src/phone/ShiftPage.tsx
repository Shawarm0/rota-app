import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, CalendarX, Clock, Map as MapIcon, Navigation, Sun } from "lucide-react";
import { PhonePage, Group, Row, PhoneEmpty, PhoneLoading } from "./ui";
import { Avatar } from "../components/ui/Avatar";
import { CantMakeIt } from "../components/shifts/CantMakeIt";
import { useMyShifts } from "../hooks/useShifts";
import { useMyDaysOff } from "../hooks/useHolidays";
import { useClockedShifts } from "../hooks/useTime";
import { useLocations } from "../hooks/useLocations";
import { useAuthStore } from "../stores/authStore";
import { defaultMapName, openMap, placeOf } from "../lib/maps";
import { SHIFT_STATUS_LABELS } from "../lib/constants";
import * as shiftApi from "../api/shift.api";
import { formatDuration, shiftHours, toHours } from "../lib/time";
import { toDateString } from "../lib/dateUtils";

// One of your shifts: when and where, who else is on, and what you can do about it
export function PhoneShiftPage() {
  const { id } = useParams();
  const user = useAuthStore((s) => s.user);
  const { data: shifts, isLoading } = useMyShifts();
  const shift = shifts?.find((s) => s.id === id);
  const daysOff = useMyDaysOff(user?.id);
  const clocked = useClockedShifts();
  const { data: locations } = useLocations();
  const [cantMake, setCantMake] = useState(false);
  const date = shift?.date.slice(0, 10);
  const { data: others } = useQuery({ queryKey: ["whoIsOn", date], queryFn: () => shiftApi.getWhoIsOn(date!), enabled: !!date });
  const back = { to: "/my-shifts", label: "Schedule" };

  if (isLoading) {
    return (
      <PhonePage title="Shift" large={false} back={back}>
        <PhoneLoading rows={3} />
      </PhonePage>
    );
  }
  if (!shift) {
    return (
      <PhonePage title="Shift" large={false} back={back}>
        <PhoneEmpty icon={Clock} title="Not on your schedule">
          This shift may have been moved or given to someone else.
        </PhoneEmpty>
      </PhonePage>
    );
  }

  const day = new Date(shift.date);
  const store = shift.location ?? shift.rota?.location?.name ?? null;
  const place = placeOf(locations, store);
  const usual = defaultMapName();
  const off = daysOff.get(shift.date.slice(0, 10));
  const started = clocked.get(shift.id);
  const booksHolidays = user?.role === "EMPLOYEE" || user?.role === "MANAGER";
  // A day that's gone can't be asked off (desktop only lists shifts from today on)
  const past = shift.date.slice(0, 10) < toDateString(new Date());
  const team = (others ?? []).filter((s) => s.userId !== user?.id && (!store || (s.location ?? s.rota?.location?.name ?? store) === store)).sort((a, b) => toHours(a.startTime) - toHours(b.startTime));

  return (
    <PhonePage title={day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} large={false} back={back}>
      <div className="px-1 pb-5 pt-1">
        <p className="text-[15px] font-medium text-fg-3">{day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
        <p className="tnum text-[40px] font-bold leading-[46px] tracking-[-0.03em]">
          {shift.startTime} – {shift.endTime}
        </p>
        <p className="text-[15px] text-fg-3">
          {[formatDuration(shiftHours(shift.startTime, shift.endTime)), store, shift.status !== "ASSIGNED" ? SHIFT_STATUS_LABELS[shift.status] : null].filter(Boolean).join(" · ")}
        </p>
        {shift.notes && <p className="mt-3 rounded-card bg-white px-4 py-3 text-[15px] text-fg-2">{shift.notes}</p>}
      </div>

      {started && (
        <Group>
          <Row icon={Clock} title={started === "open" ? "You're clocked in" : "Clocked out"} subtitle={started === "open" ? "Clock out from Home" : undefined} to={started === "open" ? "/dashboard" : undefined} />
        </Group>
      )}

      {team.length > 0 && (
        <Group header="Working with you">
          {team.map((s) => (
            <Row
              key={s.id}
              leading={<Avatar userId={s.user?.id} firstName={s.user?.firstName} lastName={s.user?.lastName} size="lg" />}
              title={s.user ? `${s.user.firstName} ${s.user.lastName}` : "Open shift"}
              value={`${s.startTime} – ${s.endTime}`}
            />
          ))}
        </Group>
      )}

      <Group>
        {place && <Row icon={Navigation} title="Directions" value={usual === "your map app" ? undefined : usual} onClick={() => openMap(place)} chevron />}
        {place && usual !== "Google Maps" && <Row icon={MapIcon} title="Open in Google Maps" onClick={() => openMap(place, "google")} chevron />}
        <Row icon={CalendarPlus} title={user?.calendarToken ? "Your calendar link" : "Add your shifts to your calendar"} to="/settings/calendar" />
      </Group>

      {booksHolidays && !started && !past && (
        <Group footer={off ? undefined : "Your manager gets a request for the day off. Once they approve it, the shift opens for others to pick up."}>
          {off ? (
            <Row icon={Sun} title={off === "APPROVED" ? "Day off approved" : "Day off requested"} subtitle={off === "PENDING" ? "Waiting for your manager" : undefined} to="/holidays" />
          ) : (
            <Row icon={CalendarX} title="Can't make it" tone="danger" onClick={() => setCantMake(true)} chevron />
          )}
        </Group>
      )}

      <CantMakeIt shift={cantMake ? shift : null} onClose={() => setCantMake(false)} />
    </PhonePage>
  );
}
