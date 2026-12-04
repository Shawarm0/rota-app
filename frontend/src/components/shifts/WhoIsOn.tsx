import { useQuery } from "@tanstack/react-query";
import { Modal } from "../ui/Modal";
import { DayView } from "../calendar/DayView";
import { DEFAULT_CAT_COLOR, shiftStore } from "../calendar/calendarUtils";
import { fromDateString } from "../../lib/dateUtils";
import { useAuthStore } from "../../stores/authStore";
import * as shiftApi from "../../api/shift.api";

// Staff see the rest of the team only here, from one of their shifts ("See who's on that day"):
// everyone working that day at the store, read-only. The calendar itself stays just their own shifts.
export function WhoIsOn({ date, onClose }: { date: string | null; onClose: () => void }) {
  const me = useAuthStore((s) => s.user?.id);
  const { data: shifts, isLoading } = useQuery({
    queryKey: ["whoIsOn", date],
    queryFn: () => shiftApi.getWhoIsOn(date!),
    enabled: !!date,
  });
  const day = date ? fromDateString(date) : new Date();
  const stores = new Set((shifts ?? []).map((s) => shiftStore(s)));
  const names = [...stores].filter(Boolean).sort();
  return (
    <Modal
      open={!!date}
      onClose={onClose}
      size="xl"
      title={`Who's on ${day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}`}
      description={isLoading ? "Loading…" : !shifts?.length ? "No one's on that day" : names.length ? `At ${names.join(" and ")}` : undefined}
    >
      {!!shifts?.length && (
        <div className="-mx-5 -mb-5 border-t border-line sm:-mx-6 sm:-mb-6">
          <DayView
            day={day}
            shifts={shifts}
            holidays={[]}
            // You in the accent colour, everyone else in grey
            colorOf={(s) => (s.userId === me ? DEFAULT_CAT_COLOR : "#9AA0AA")}
            canEdit={() => false}
            onEdit={() => undefined}
            onPick={() => undefined}
            showStore={stores.size > 1}
          />
        </div>
      )}
    </Modal>
  );
}
