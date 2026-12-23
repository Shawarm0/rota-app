import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronRight, ShoppingBag } from "lucide-react";
import { PhonePage, Group, Row, PhoneEmpty, PhoneLoading, DateBlock, BigButton } from "./ui";
import { Avatar } from "../components/ui/Avatar";
import { useAvailableShifts, useClaimShift } from "../hooks/useShifts";
import { useApprovedHolidays } from "../hooks/useHolidays";
import { overlaps } from "../hooks/useAvailability";
import { useAuthStore } from "../stores/authStore";
import * as shiftApi from "../api/shift.api";
import { formatDuration, formatHours, shiftHours, toHours } from "../lib/time";
import { isSameDay } from "../lib/dateUtils";
import type { Shift } from "../types";

// Why you can't take an open shift: you're off, or already working then
function useWarnings(shifts: Shift[] | undefined) {
  const myId = useAuthStore((s) => s.user?.id);
  const days = (shifts ?? []).map((s) => s.date.slice(0, 10)).sort();
  const from = days[0];
  const to = days[days.length - 1];
  const { data: mine } = useQuery({ queryKey: ["myShifts", from, to], queryFn: () => shiftApi.getMyShifts(from, to), enabled: !!from });
  const { data: holidays } = useApprovedHolidays(from, to, !!from);
  return useMemo(
    () =>
      (s: Shift): string | null => {
        const day = s.date.slice(0, 10);
        if ((holidays ?? []).some((h) => h.userId === myId && h.status === "APPROVED" && h.date.slice(0, 10) === day)) return "You're on holiday that day";
        const clash = (mine ?? []).find((m) => m.date.slice(0, 10) === day && overlaps(m, s));
        return clash ? `Overlaps your ${clash.startTime}–${clash.endTime} shift` : null;
      },
    [mine, holidays, myId],
  );
}

// Open shifts anyone can pick up; each opens to see it and claim it
export function PhoneShiftPot() {
  const { data: shifts, isLoading } = useAvailableShifts();
  const warningFor = useWarnings(shifts);
  const hours = (shifts ?? []).reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);
  const count = shifts?.length ?? 0;
  return (
    <PhonePage title="Shift pot" subtitle={isLoading ? undefined : count ? `${count} open ${count === 1 ? "shift" : "shifts"} · ${formatHours(hours)}` : undefined}>
      {isLoading ? (
        <PhoneLoading rows={4} />
      ) : !count ? (
        <PhoneEmpty icon={ShoppingBag} title="No open shifts">
          There's nothing to pick up right now. You'll get a notification when a shift needs cover.
        </PhoneEmpty>
      ) : (
        <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">
          {shifts!.map((s) => {
            const warning = warningFor(s);
            const store = s.location ?? s.rota?.location?.name;
            return (
              <Link key={s.id} to={`/shift-pot/${s.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-line-soft">
                <DateBlock date={new Date(s.date)} tone={isSameDay(s.date, new Date()) ? "today" : "default"} />
                <span className="min-w-0 flex-1">
                  <span className="tnum block text-[17px] font-semibold">
                    {s.startTime} – {s.endTime}
                  </span>
                  <span className="block truncate text-[13px] text-fg-3">{[formatHours(shiftHours(s.startTime, s.endTime)), store].filter(Boolean).join(" · ")}</span>
                  {warning && <span className="mt-0.5 block text-[13px] font-medium text-bad">{warning}</span>}
                </span>
                <ChevronRight className="h-[18px] w-[18px] flex-shrink-0 text-fg-3/70" strokeWidth={2.2} />
              </Link>
            );
          })}
        </div>
      )}
    </PhonePage>
  );
}

const UNDO_SECONDS = 4;

// One open shift: when and where, who's on, and Claim (with a few seconds to undo it)
export function PhonePotShift() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: shifts, isLoading } = useAvailableShifts();
  const shift = shifts?.find((s) => s.id === id);
  const warningFor = useWarnings(shift ? [shift] : undefined);
  const claim = useClaimShift();
  const date = shift?.date.slice(0, 10);
  const { data: others } = useQuery({ queryKey: ["whoIsOn", date], queryFn: () => shiftApi.getWhoIsOn(date!), enabled: !!date });
  const [countdown, setCountdown] = useState<number | null>(null);
  const timer = useRef<number | null>(null);
  const back = { to: "/shift-pot", label: "Shift pot" };

  const send = () => {
    if (!id) return;
    claim.mutate(id, { onSuccess: () => navigate(`/my-shifts/${id}`, { replace: true }) });
  };
  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  };
  const start = () => {
    setCountdown(UNDO_SECONDS);
    let left = UNDO_SECONDS;
    timer.current = window.setInterval(() => {
      left -= 1;
      if (left > 0) setCountdown(left);
      else {
        stop();
        setCountdown(null);
        send();
      }
    }, 1000);
  };
  const undo = () => {
    stop();
    setCountdown(null);
  };
  // Leaving during the countdown still claims it: Undo is the only way not to
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(
    () => () => {
      if (timer.current) {
        stop();
        sendRef.current();
      }
    },
    [],
  );

  if (isLoading) {
    return (
      <PhonePage title="Open shift" large={false} back={back}>
        <PhoneLoading rows={3} />
      </PhonePage>
    );
  }
  if (!shift) {
    return (
      <PhonePage title="Open shift" large={false} back={back}>
        <PhoneEmpty icon={ShoppingBag} title="Already taken">
          Someone has picked this shift up, or it's been removed.
        </PhoneEmpty>
      </PhonePage>
    );
  }

  const day = new Date(shift.date);
  const store = shift.location ?? shift.rota?.location?.name ?? null;
  const warning = warningFor(shift);
  const team = (others ?? []).filter((s) => s.id !== shift.id).sort((a, b) => toHours(a.startTime) - toHours(b.startTime));

  return (
    <PhonePage
      title="Open shift"
      large={false}
      back={back}
      bottom={
        warning ? undefined : countdown !== null ? (
          <BigButton tone="plain" onClick={undo}>
            Undo · claiming in {countdown}
          </BigButton>
        ) : (
          <BigButton tone="iris" loading={claim.isPending} onClick={start}>
            Claim this shift
          </BigButton>
        )
      }
    >
      <div className="px-1 pb-5 pt-1">
        <p className="text-[15px] font-medium text-fg-3">{day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
        <p className="tnum text-[40px] font-bold leading-[46px] tracking-[-0.03em]">
          {shift.startTime} – {shift.endTime}
        </p>
        <p className="text-[15px] text-fg-3">{[formatDuration(shiftHours(shift.startTime, shift.endTime)), store].filter(Boolean).join(" · ")}</p>
        {shift.notes && <p className="mt-3 rounded-card bg-white px-4 py-3 text-[15px] text-fg-2">{shift.notes}</p>}
      </div>
      {warning && (
        <div className="mb-6 flex items-start gap-2.5 rounded-card bg-bad-soft px-4 py-3 text-[15px] text-bad">
          <AlertTriangle className="mt-0.5 h-[18px] w-[18px] flex-shrink-0" />
          <span>{warning}, so you can't take it.</span>
        </div>
      )}
      {team.length > 0 && (
        <Group header="Also working that day">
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
    </PhonePage>
  );
}
