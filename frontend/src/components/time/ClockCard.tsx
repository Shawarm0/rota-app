import { useEffect, useState } from "react";
import { Coffee, LogIn, LogOut, MapPin, Timer } from "lucide-react";
import { toast } from "../ui/Toast";
import { currentPosition } from "../../lib/geolocation";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { DirectionsLink } from "../shifts/DirectionsLink";
import { useClockIn, useClockOut, useEndBreak, useLeaveEarly, useMyClock, useStartBreak, useUndoClockOut } from "../../hooks/useTime";
import { useFeatures } from "../../hooks/useFeatures";
import { LEFT_EARLY, UNDO_CLOCK_OUT_MINUTES, type EntryShift, type TimeEntry } from "../../api/time.api";
import { durationText } from "../../lib/durations";
import { confirmAction } from "../../lib/confirm";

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
  const { has } = useFeatures();
  const clockIn = useClockIn();
  const clockOut = useClockOut();
  const startBreak = useStartBreak();
  const endBreak = useEndBreak();
  const undoClockOut = useUndoClockOut();
  const leaveEarly = useLeaveEarly();
  const [leaving, setLeaving] = useState(false);
  const [reason, setReason] = useState("");
  const [, tick] = useState(0);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  // Not on their plan (any more)
  if (!data || !has("CLOCKING")) return null;

  const { open, shifts, done } = data;
  const busy = locating || clockIn.isPending || clockOut.isPending || startBreak.isPending || endBreak.isPending || undoClockOut.isPending || leaveEarly.isPending;
  const leftEarly = (e: TimeEntry) => !!e.note?.startsWith(LEFT_EARLY);

  // Stores with a location need them there; others don't ask
  const withPosition = async (fenced: boolean, then: (position?: Awaited<ReturnType<typeof currentPosition>>) => void) => {
    if (!fenced) return then();
    setLocating(true);
    try {
      then(await currentPosition());
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setLocating(false);
    }
  };
  const undo = (entry: TimeEntry) => withPosition(entry.location?.clockRadiusMeters != null, (position) => undoClockOut.mutate(position));
  const finish = () =>
    clockOut.mutate(undefined, {
      onSuccess: (entry) => toast(`Clocked out at ${timeOf(entry.clockOut ?? new Date().toISOString())}`, "success", { action: { label: "Undo", onClick: () => undo(entry) } }),
    });
  // The last clock-out, if it can still be undone
  const lastOut = [...data.done].filter((e) => e.clockOut).sort((a, b) => b.clockOut!.localeCompare(a.clockOut!))[0];
  const undoable =
    !open &&
    lastOut &&
    lastOut.status === "PENDING" &&
    !lastOut.editedById &&
    // Leaving early was on purpose, and the manager has been told
    !leftEarly(lastOut) &&
    Date.now() - new Date(lastOut.clockOut!).getTime() < UNDO_CLOCK_OUT_MINUTES * 60_000;
  const undoLine = undoable && (
    <p className="mt-3 flex flex-wrap items-center gap-x-2 border-t border-line-soft pt-3 text-[13px] text-fg-2">
      Clocked out at {timeOf(lastOut.clockOut!)} by mistake?
      <Button size="sm" variant="secondary" onClick={() => undo(lastOut)} disabled={busy}>
        Undo clock-out
      </Button>
    </p>
  );

  // Stores with a location check where the phone is first; others clock in straight away
  const clockInFor = async (shift: EntryShift) => {
    // Hours before the shift it's usually a slip of the thumb, and paid time starts from here
    const early = toMin(shift.startTime) - minutesNow();
    if (early > 60) {
      const ok = await confirmAction({
        title: `Clock in ${durationText(early)} early?`,
        body: `Your shift starts at ${shift.startTime}. Your hours will count from now.`,
        confirmLabel: "Clock in now",
        cancelLabel: "Not yet",
        tone: "default",
      });
      if (!ok) return;
    }
    withPosition(!!shift.fence, (position) => clockIn.mutate({ shiftId: shift.id, position }));
  };

  if (open) {
    const now = Date.now();
    const onBreakFor = open.breakStartedAt ? (now - new Date(open.breakStartedAt).getTime()) / 60_000 : 0;
    const worked = (now - new Date(open.clockIn).getTime()) / 60_000 - open.breakMinutes - onBreakFor;
    const shift = open.shift;
    // Before the shift is due to end, they can leave early and say why (overnight shifts always can)
    const canLeaveEarly = !!shift && (toMin(shift.endTime) <= toMin(shift.startTime) || toMin(shift.endTime) - minutesNow() > 5);
    const closeLeaving = () => {
      setLeaving(false);
      setReason("");
    };
    const leave = () =>
      leaveEarly.mutate(reason.trim(), {
        onSuccess: (entry) => {
          closeLeaving();
          toast(`Clocked out at ${timeOf(entry.clockOut ?? new Date().toISOString())}. Your manager knows you've left.`, "success");
        },
      });
    return (
      <>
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
          <div className="flex gap-2 max-sm:w-full max-sm:[&>*]:min-h-[46px] max-sm:[&>*]:flex-1 max-sm:[&>*]:text-[16px]">
            {open.breakStartedAt ? (
              <Button variant="secondary" onClick={() => endBreak.mutate(undefined)} disabled={busy}>
                <Coffee className="h-4 w-4" /> End break
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => startBreak.mutate(undefined)} disabled={busy}>
                <Coffee className="h-4 w-4" /> Start break
              </Button>
            )}
            <Button onClick={finish} loading={clockOut.isPending} disabled={busy}>
              <LogOut className="h-4 w-4" /> Clock out
            </Button>
          </div>
        </div>
        {canLeaveEarly && (
          <p className="mt-3 border-t border-ok/20 pt-3 text-[13px] text-fg-2">
            Can't finish your shift?{" "}
            <button type="button" onClick={() => setLeaving(true)} disabled={busy} className="font-medium text-iris underline-offset-2 hover:underline disabled:opacity-50">
              Need to leave early?
            </button>
          </p>
        )}
      </section>
      <Modal
        open={leaving}
        onClose={closeLeaving}
        dirty={!!reason.trim()}
        title="Leaving early?"
        description={shift ? `Your shift is ${shift.startTime}–${shift.endTime}${storeOf(shift, open) ? ` at ${storeOf(shift, open)}` : ""}` : undefined}
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" type="button" onClick={closeLeaving}>
              Stay clocked in
            </Button>
            <Button type="button" onClick={leave} loading={leaveEarly.isPending} disabled={!reason.trim()}>
              <LogOut className="h-4 w-4" /> Clock out and tell my manager
            </Button>
          </div>
        }
      >
        <p className="text-sm text-fg-2">
          This clocks you out now and lets your manager know straight away, so they can find someone to cover the rest of your shift. You're paid for the time you've worked.
        </p>
        <Input
          id="leave-early-reason"
          label="Why are you leaving?"
          wrapperClassName="mt-4"
          maxLength={180}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Feeling unwell"
          autoFocus
        />
      </Modal>
      </>
    );
  }

  // The next shift today that hasn't finished. One they've already clocked out of can be clocked into again
  // (back from a break they clocked out for, or a clock-out too long ago to undo).
  const worked = new Set(done.map((e) => e.shiftId));
  // A shift they left early is over for them
  const left = new Set(done.filter(leftEarly).map((e) => e.shiftId));
  const now = minutesNow();
  const next = shifts.find((s) => !left.has(s.id) && (toMin(s.endTime) > now || toMin(s.endTime) <= toMin(s.startTime)));

  if (next) {
    const diff = toMin(next.startTime) - now;
    const again = worked.has(next.id);
    const when = again ? `You clocked out at ${timeOf(lastOut?.clockOut ?? new Date().toISOString())}` : diff > 0 ? `Starts in ${durationText(diff)}` : diff === 0 ? "Starts now" : `Started ${durationText(-diff)} ago`;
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
                <MapPin className="h-3 w-3" /> Clock in when you're at {next.fence.store}. Rota checks your location once, when you tap.{" "}
                <DirectionsLink storeName={next.fence.store} className="text-iris" />
              </p>
            )}
          </div>
          <Button onClick={() => clockInFor(next)} loading={locating || clockIn.isPending} className="max-sm:min-h-[46px] max-sm:w-full max-sm:text-[16px]">
            <LogIn className="h-4 w-4" /> {locating ? "Checking where you are…" : again ? "Clock in again" : "Clock in"}
          </Button>
        </div>
        {undoLine}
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
        {done.some(leftEarly) && <span className="text-fg-3"> · You left early, and your manager knows</span>}
        {undoLine}
      </section>
    );
  }
  return null;
}
