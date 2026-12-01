import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { Modal } from "../ui/Modal";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Button } from "../ui/Button";
import { useCreateAdditionalShift } from "../../hooks/useShifts";
import { useUsers } from "../../hooks/useUsers";
import { useLocations } from "../../hooks/useLocations";
import { usePermissions } from "../../hooks/usePermissions";
import { STAFF_ROLES } from "../../types";
import { ShiftTemplatePicker } from "./ShiftTemplatePicker";
import { applyShiftTemplate } from "../../lib/shiftTemplates";

interface AdditionalShiftForm {
  userId: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
  requestCover: boolean;
}

export function AdditionalShiftModal({ open, onClose, defaultDate }: { open: boolean; onClose: () => void; defaultDate?: string }) {
  const { data: employees } = useUsers(STAFF_ROLES);
  const { data: locations } = useLocations();
  const createAdditionalShift = useCreateAdditionalShift();
  const form = useForm<AdditionalShiftForm>();
  const { editableStores, storeOptions } = usePermissions();
  const defaultStore = editableStores?.[0]?.name ?? "";
  const isAssigned = Boolean(form.watch("userId"));

  useEffect(() => {
    if (open) form.reset({ userId: "", date: defaultDate ?? "", startTime: "", endTime: "", location: defaultStore, notes: "", requestCover: true });
  }, [open, defaultDate, form, defaultStore]);

  return (
    <Modal open={open} onClose={onClose} title="Additional shift" description="Add a one-off shift for someone, or post an open shift">
      <form
        onSubmit={form.handleSubmit((data) => {
          createAdditionalShift.mutate(
            {
              ...data,
              // Leaving the employee empty creates an open shift
              userId: data.userId || undefined,
              location: data.location || undefined,
              notes: data.notes || undefined,
              requestCover: !data.userId && data.requestCover,
            },
            { onSuccess: onClose },
          );
        })}
        className="flex flex-col gap-4"
      >
        <ShiftTemplatePicker
          store={form.watch("location")}
          selected={{ startTime: form.watch("startTime"), endTime: form.watch("endTime") }}
          onPick={(t) => applyShiftTemplate(t, (field, value) => form.setValue(field, value))}
        />
        <Select
          id="userId"
          label="Employee"
          options={[
            { value: "", label: "Open shift (anyone can pick it up)" },
            ...(employees
              ?.filter((e) => e.active !== false)
              .map((e) => ({
                value: e.id,
                label: `${e.firstName} ${e.lastName}${e.location ? ` (${e.location.name})` : ""}`,
              })) || []),
          ]}
          {...form.register("userId")}
        />
        {!isAssigned && (
          <label className="-mt-1 flex items-center gap-2.5 rounded-control bg-canvas px-3 py-2.5 text-[13px] text-fg-2 cursor-pointer">
            <input type="checkbox" className="h-4 w-4 accent-iris" {...form.register("requestCover")} />
            Ask staff to cover it now
          </label>
        )}
        <Input id="date" label="Date" type="date" {...form.register("date", { required: true })} />
        <div className="grid grid-cols-2 gap-3">
          <Input id="startTime" label="Start" type="time" {...form.register("startTime", { required: true })} />
          <Input id="endTime" label="End" type="time" {...form.register("endTime", { required: true })} />
        </div>
        <Select
          id="location"
          label="Location"
          // Only stores this person can change
          options={storeOptions(locations)}
          {...form.register("location")}
        />
        <Input id="notes" label="Note (optional)" placeholder="Anything they should know" {...form.register("notes")} />
        <div className="flex justify-end gap-2.5 border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
          <Button variant="secondary" type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={createAdditionalShift.isPending}>{isAssigned ? "Add shift" : "Post open shift"}</Button>
        </div>
      </form>
    </Modal>
  );
}
