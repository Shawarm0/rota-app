import { useEffect, useRef, useState } from "react";
import { Card } from "../ui/Card";
import { DayNumbers } from "./DayNumbers";
import { useSetStaffTargets } from "../../hooks/useLocations";
import type { Location } from "../../types";

// How many people a store wants on each day whatever they do. Separate from the roles' own numbers,
// and just as optional: 0 means no target.
export function PeopleEachDay({ store, bare }: { store: Location; bare?: boolean }) {
  const save = useSetStaffTargets();
  const [days, setDays] = useState(() => Array.from({ length: 7 }, (_, i) => store.staffTargets?.[i] || 0));
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const unsaved = useRef<number[] | null>(null);
  const send = () => {
    clearTimeout(timer.current);
    if (unsaved.current) save.mutate({ id: store.id, staffTargets: unsaved.current });
    unsaved.current = null;
  };
  const sendRef = useRef(send);
  sendRef.current = send;
  // Leaving the page saves what's left
  useEffect(() => () => sendRef.current(), []);
  const change = (next: number[]) => {
    setDays(next);
    unsaved.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => sendRef.current(), 900);
  };
  const fields = <DayNumbers roomy days={days} onChange={change} what="People wanted" />;
  if (bare) return fields;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-x-10 gap-y-3">
      <div className="max-w-[360px]">
        <h2 className="text-[15px] font-semibold">People each day at {store.name}</h2>
        <p className="mt-0.5 text-[13px] leading-[18px] text-fg-3">In total, whatever their role. Days below it show in red on the rota. Leave at 0 for no target.</p>
      </div>
      <div className="w-full max-w-[480px]">{fields}</div>
    </Card>
  );
}
