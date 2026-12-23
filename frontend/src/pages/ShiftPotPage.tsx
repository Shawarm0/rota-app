import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShoppingBag } from "lucide-react";
import { TopBar } from "../components/layout/TopBar";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { ListSkeleton } from "../components/ui/Skeleton";
import { ShiftRow } from "../components/shifts/ShiftRow";
import { useAvailableShifts, useClaimShift } from "../hooks/useShifts";
import { useApprovedHolidays } from "../hooks/useHolidays";
import { overlaps } from "../hooks/useAvailability";
import { useAuthStore } from "../stores/authStore";
import * as shiftApi from "../api/shift.api";
import { formatHours, shiftHours } from "../lib/time";
import type { Shift } from "../types";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { PhoneShiftPot } from "../phone/ShiftPot";

function ShiftPotPageDesktop() {
  const { data: shifts, isLoading } = useAvailableShifts();
  const claimMutation = useClaimShift();
  const myId = useAuthStore((s) => s.user?.id);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const count = shifts?.length || 0;
  const hours = (shifts ?? []).reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);

  // Your own shifts and holidays over the same days: those you can't claim say why
  const days = (shifts ?? []).map((s) => s.date.slice(0, 10)).sort();
  const from = days[0];
  const to = days[days.length - 1];
  const { data: mine } = useQuery({ queryKey: ["myShifts", from, to], queryFn: () => shiftApi.getMyShifts(from, to), enabled: !!from });
  const { data: holidays } = useApprovedHolidays(from, to, !!from);

  const warningFor = useMemo(() => {
    return (s: Shift): string | null => {
      const day = s.date.slice(0, 10);
      if ((holidays ?? []).some((h) => h.userId === myId && h.status === "APPROVED" && h.date.slice(0, 10) === day)) return "You're on holiday that day";
      const clash = (mine ?? []).find((m) => m.date.slice(0, 10) === day && overlaps(m, s));
      return clash ? `Overlaps your ${clash.startTime}–${clash.endTime} shift` : null;
    };
  }, [mine, holidays, myId]);

  const claim = (shift: Shift) => {
    setClaimingId(shift.id);
    claimMutation.mutate(shift.id, { onSettled: () => setClaimingId(null) });
  };

  return (
    <>
      <TopBar
        title="Shift pot"
        subtitle={isLoading ? undefined : count ? `${count} open shift${count !== 1 ? "s" : ""} · ${formatHours(hours)} to pick up` : "Open shifts anyone can pick up"}
      />
      <div className="max-w-[880px] px-4 pb-10 pt-3 md:px-8 md:pt-0">
        {isLoading ? (
          <Card padding={false} className="overflow-hidden">
            <ListSkeleton rows={4} avatar={false} />
          </Card>
        ) : !shifts?.length ? (
          <Card>
            <EmptyState icon={ShoppingBag} title="No open shifts" description="There's nothing to pick up right now. We'll notify you when a shift needs cover." />
          </Card>
        ) : (
          <Card padding={false} className="divide-y divide-line-soft overflow-hidden">
            {shifts.map((shift) => {
              const warning = warningFor(shift);
              return (
                <ShiftRow
                  key={shift.id}
                  shift={shift}
                  warning={warning}
                  hideStatus
                  // Someone who's off or already working then can't take it, so there's nothing to press
                  action={
                    warning ? undefined : (
                      <Button size="sm" loading={claimingId === shift.id} disabled={claimMutation.isPending} onClick={() => claim(shift)}>
                        Claim
                      </Button>
                    )
                  }
                />
              );
            })}
          </Card>
        )}
      </div>
    </>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function ShiftPotPage() {
  const isDesktop = useIsDesktop();
  return isDesktop ? <ShiftPotPageDesktop /> : <PhoneShiftPot />;
}
