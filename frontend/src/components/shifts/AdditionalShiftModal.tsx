import { ShiftSheet } from "./ShiftSheet";
import { useCreateAdditionalShift } from "../../hooks/useShifts";
import { useUsers } from "../../hooks/useUsers";
import { useLocations } from "../../hooks/useLocations";
import { usePermissions } from "../../hooks/usePermissions";
import { STAFF_ROLES } from "../../types";

// A one-off shift for someone, or an open shift for anyone to pick up
export function AdditionalShiftModal({
  open,
  onClose,
  defaultDate,
  defaultUserId,
  preset,
}: {
  open: boolean;
  onClose: () => void;
  defaultDate?: string;
  defaultUserId?: string;
  // Times, store and note to start with, e.g. from a shift template
  preset?: { startTime?: string; endTime?: string; location?: string; notes?: string };
}) {
  const { data: employees } = useUsers(STAFF_ROLES);
  const { data: locations } = useLocations();
  const createAdditionalShift = useCreateAdditionalShift();
  const { editableStores, storeOptions } = usePermissions();
  const stores = storeOptions(locations);
  const defaultStore = editableStores?.[0]?.name ?? "";

  return (
    <ShiftSheet
      open={open}
      onClose={onClose}
      variant="dialog"
      title="Additional shift"
      pickDate
      coverChoice
      people={(employees ?? []).filter((e) => e.active !== false)}
      stores={stores}
      initial={{
        userId: defaultUserId ?? "",
        date: defaultDate ?? "",
        location: preset?.location ?? (defaultStore || stores[0]?.value || ""),
        startTime: preset?.startTime ?? "",
        endTime: preset?.endTime ?? "",
        notes: preset?.notes ?? "",
        requestCover: true,
      }}
      submitting={createAdditionalShift.isPending}
      submitLabel={(v) => (v.userId ? "Add shift" : "Post open shift")}
      onSubmit={(v) =>
        createAdditionalShift.mutate(
          {
            date: v.date,
            startTime: v.startTime,
            endTime: v.endTime,
            // Leaving the person empty creates an open shift
            userId: v.userId || undefined,
            location: v.location || undefined,
            notes: v.notes || undefined,
            requestCover: !v.userId && v.requestCover,
          },
          { onSuccess: onClose },
        )
      }
    />
  );
}
