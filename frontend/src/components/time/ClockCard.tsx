import { useEffect, useState } from "react";
import { Coffee, LogIn, LogOut, MapPin, Timer } from "lucide-react";
import { toast } from "../ui/Toast";
import { currentPosition } from "../../lib/geolocation";
import { Button } from "../ui/Button";
import { useClockIn, useClockOut, useEndBreak, useMyClock, useStartBreak } from "../../hooks/useTime";
import type { EntryShift, TimeEntry } from "../../api/time.api";
import { durationText } from "../../lib/durations";

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const storeOf = (s: EntryShift | null | undefined, e?: TimeEntry | null) => e?.location?.name ?? s?.location ?? s?.rota.location?.name ?? null;
const minutesNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// Clock in, take a break and clock out for today's shift. Shows nothing on days with no shift.
export function ClockCard() {
  const { data } = useMyClock();
  const clockIn = useClockIn();
  const clockOut = useClockOut();
  const startBreak = useStartBreak();
  const endBreak = useEndBreak();
  const [, tick] = useState(0);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  if (!data) return null;

  const { open, shifts, done } = data;
  const busy = locating || clockIn.isPending || clockOut.isPending || startBreak.isPending || endBreak.isPending;

  // Stores with a location check where the phone is first; others clock in straight away
  const clockInFor = async (shift: EntryShift) => {
    if (!shift.fence) return clockIn.mutate({ shiftId: shift.id });
    setLocating(true);
    try {
      const position = await currentPosition();
      clockIn.mutate({ shiftId: shift.id, position });
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setLocating(false);
    }
  };

  if (open) {
    const now = Date.now();
    const onBreakFor = open.breakStartedAt ? (now - new Date(open.breakStartedAt).getTime()) / 60_000 : 0;
    const worked = (now - new Date(open.clockIn).getTime()) / 60_000 - open.breakMinutes - onBreakFor;
    const shift = open.shift;
    return (
      <section aria-label="Clocked in" className="rounded-card border border-ok/40 bg-ok-soft/40 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ok text-white">
              <Timer className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[13px] text-fg-2">
                {open.breakStartedAt ? `On a break since ${timeOf(open.breakStartedAt)}` : `Clocked in at ${timeOf(open.clockIn)}`}
                {storeOf(shift, open) && ` · ${storeOf(shift, open)}`}
              </p>
              <p className="tnum text-xl font-semibold">
                {open.breakStartedAt ? `${durationText(onBreakFor)} break` : `${durationText(worked)} worked`}
              </p>
              {shift && <p className="text-xs text-fg-3">Shift {shift.startTime}–{shift.endTime}{open.breakMinutes > 0 && ` · ${durationText(open.breakMinutes)} break so far`}</p>}
            </div>
          </div>
          <div className="flex gap-2">
            {open.breakStartedAt ? (
              <Button variant="secondary" onClick={() => endBreak.mutate(undefined)} disabled={busy}>
                <Coffee className="h-4 w-4" /> End break
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => startBreak.mutate(undefined)} disabled={busy}>
                <Coffee className="h-4 w-4" /> Start break
              </Button>
            )}
            <Button onClick={() => clockOut.mutate(undefined)} loading={clockOut.isPending} disabled={busy}>
              <LogOut className="h-4 w-4" /> Clock out
            </Button>
          </div>
        </div>
      </section>
    );
  }

  // The next shift today that hasn't been worked yet and hasn't long finished
  const worked = new Set(done.map((e) => e.shiftId));
  const now = minutesNow();
  const next = shifts.find((s) => !worked.has(s.id) && (toMin(s.endTime) > now || toMin(s.endTime) <= toMin(s.startTime)));

  if (next) {
    const diff = toMin(next.startTime) - now;
    const when = diff > 0 ? `Starts in ${durationText(diff)}` : diff === 0 ? "Starts now" : `Started ${durationText(-diff)} ago`;
    return (
      <section aria-label="Clock in" className="rounded-card border border-line bg-white px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[13px] text-fg-3">{when}</p>
            <p className="tnum text-lg font-semibold">
              Today {next.startTime}–{next.endTime}
              {storeOf(next) && <span className="font-normal text-fg-2"> · {storeOf(next)}</span>}
            </p>
            {next.fence && (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-fg-3">
                <MapPin className="h-3 w-3" /> Clock in when you're at {next.fence.store}. Rota checks your location once, when you tap.
              </p>
            )}
          </div>
          <Button onClick={() => clockInFor(next)} loading={locating || clockIn.isPending}>
            <LogIn className="h-4 w-4" /> {locating ? "Checking where you are…" : "Clock in"}
          </Button>
        </div>
      </section>
    );
  }

  if (done.length) {
    const total = done.reduce((m, e) => m + (new Date(e.clockOut ?? e.clockIn).getTime() - new Date(e.clockIn).getTime()) / 60_000 - e.breakMinutes, 0);
    return (
      <section aria-label="Today's hours" className="rounded-card border border-line bg-white px-4 py-3.5 text-sm sm:px-5">
        <span className="text-fg-3">You worked today: </span>
        <span className="tnum font-medium">
          {done.map((e) => `${timeOf(e.clockIn)}–${e.clockOut ? timeOf(e.clockOut) : "…"}`).join(", ")} · {durationText(total)}
        </span>
      </section>
    );
  }
  return null;
}
