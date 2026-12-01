import { useState } from "react";
import { TopBar } from "../components/layout/TopBar";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Spinner } from "../components/ui/Spinner";
import { EmptyState } from "../components/ui/EmptyState";
import { ShiftRow } from "../components/shifts/ShiftRow";
import { useAvailableShifts, useClaimShift } from "../hooks/useShifts";
import { formatHours, shiftHours } from "../lib/time";
import { ShoppingBag } from "lucide-react";

export function ShiftPotPage() {
  const { data: shifts, isLoading } = useAvailableShifts();
  const claimMutation = useClaimShift();
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const count = shifts?.length || 0;
  const hours = (shifts ?? []).reduce((h, s) => h + shiftHours(s.startTime, s.endTime), 0);

  return (
    <>
      <TopBar
        title="Shift pot"
        subtitle={isLoading ? undefined : count ? `${count} open shift${count !== 1 ? "s" : ""} · ${formatHours(hours)} to pick up` : "Open shifts anyone can pick up"}
      />
      <div className="max-w-[880px] px-4 pb-10 pt-3 md:px-8 md:pt-0">
        {isLoading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : !shifts?.length ? (
          <Card>
            <EmptyState icon={ShoppingBag} title="No open shifts" description="There's nothing to pick up right now. We'll notify you when a shift needs cover." />
          </Card>
        ) : (
          <Card padding={false} className="divide-y divide-line-soft overflow-hidden">
            {shifts.map((shift) => (
              <ShiftRow
                key={shift.id}
                shift={shift}
                action={
                  <Button
                    size="sm"
                    loading={claimingId === shift.id}
                    disabled={claimMutation.isPending}
                    onClick={() => {
                      setClaimingId(shift.id);
                      claimMutation.mutate(shift.id, { onSettled: () => setClaimingId(null) });
                    }}
                  >
                    Claim
                  </Button>
                }
              />
            ))}
          </Card>
        )}
      </div>
    </>
  );
}
