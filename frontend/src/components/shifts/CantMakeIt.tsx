import { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { useRequestHoliday } from "../../hooks/useHolidays";
import type { Shift } from "../../types";

// Staff can't hand a shift to someone themselves: they ask for that day off, tied to the shift.
// Once their manager approves it, the shift opens for others to pick up.
export function CantMakeIt({ shift, onClose }: { shift: Shift | null; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const request = useRequestHoliday();
  const date = shift ? new Date(shift.date) : null;
  const store = shift?.location ?? shift?.rota?.location?.name;
  const close = () => {
    setReason("");
    onClose();
  };
  return (
    <Modal
      open={!!shift}
      onClose={close}
      dirty={!!reason.trim()}
      title="Can't make this shift?"
      description={date ? `${date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · ${shift!.startTime}–${shift!.endTime}${store ? ` · ${store}` : ""}` : undefined}
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="secondary" type="button" onClick={close}>
            Keep it
          </Button>
          <Button
            type="button"
            loading={request.isPending}
            onClick={() =>
              shift &&
              request.mutate({ date: shift.date.slice(0, 10), days: 1, shiftId: shift.id, reason: reason.trim() || undefined }, { onSuccess: close })
            }
          >
            Ask for the day off
          </Button>
        </div>
      }
    >
      <p className="text-sm text-fg-2">Your manager gets the request. Once they approve it, the shift opens for others to pick up, and it comes off your shifts.</p>
      <Input
        id="cant-make-it-reason"
        label="Reason (optional)"
        wrapperClassName="mt-4"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="e.g. Dentist appointment"
      />
    </Modal>
  );
}

