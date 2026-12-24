import { ShiftSheet } from "./ShiftSheet";
import { useCreateAdditionalShift } from "../../hooks/useShifts";
import { useUsers } from "../../hooks/useUsers";
import { useLocations } from "../../hooks/useLocations";
import { useStoreView } from "../../hooks/useStoreView";
import { usePermissions } from "../../hooks/usePermissions";
import { useRoles } from "../../hooks/useRoles";
import { STAFF_ROLES } from "../../types";
import { term } from "../../lib/terms";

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
  const { editableStores, storeOptions, isManager } = usePermissions();
  const { data: roles } = useRoles(isManager);
  const { globalStore } = useStoreView();
  // Only stores this tab may change; it starts on the tab's store
  // With one store it's that one; with several, one has to be picked
  const real = storeOptions(locations).filter((o) => o.value);
  const stores = real.length > 1 ? [{ value: "", label: `Pick ${term.aStore}` }, ...real] : real;
  const offered = (name: string | null | undefined) => !!name && stores.some((o) => o.value === name);
  const defaultStore = [globalStore?.name, editableStores?.[0]?.name].find(offered) ?? (real.length === 1 ? real[0].value : "");

  // Adding one for someone in particular: where they're based
  const personHome = employees?.find((e) => e.id === defaultUserId)?.location?.name;
  const personStore = offered(personHome) ? personHome! : "";

  return (
    <ShiftSheet
      open={open}
      onClose={onClose}
      variant="dialog"
      title="Additional shift"
      pickDate
      coverChoice
      needsStore={real.length > 0}
      people={(employees ?? []).filter((e) => e.active !== false)}
      stores={stores}
      roles={roles}
      initial={{
        userId: defaultUserId ?? "",
        date: defaultDate ?? "",
        location: offered(preset?.location) ? preset!.location! : defaultStore || personStore,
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
            categoryId: v.categoryId || undefined,
            requestCover: !v.userId && v.requestCover,
          },
          { onSuccess: onClose },
        )
      }
    />
  );
}
