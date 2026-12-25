import { useQuery } from "@tanstack/react-query";
import { ShiftSheet } from "./ShiftSheet";
import { useUpdateShift, useDeleteShift } from "../../hooks/useRotas";
import { useLocations } from "../../hooks/useLocations";
import { usePermissions } from "../../hooks/usePermissions";
import { useRoles } from "../../hooks/useRoles";
import { confirmAction } from "../../lib/confirm";
import * as userApi from "../../api/user.api";
import { STAFF_ROLES } from "../../types";
import type { Shift } from "../../types";

// Changing or deleting one published shift, from the calendar or the phone's Schedule
export function EditShiftSheet({ shift, onClose }: { shift: Shift | null; onClose: () => void }) {
  const { storeOptions, isManager } = usePermissions();
  const { data: roles } = useRoles(isManager);
  const { data: employees } = useQuery({ queryKey: ["users", "EMPLOYEE"], queryFn: () => userApi.listUsers(STAFF_ROLES) });
  const { data: locations } = useLocations();
  const updateShift = useUpdateShift();
  const deleteShift = useDeleteShift();
  return (
    <ShiftSheet
      open={!!shift}
      onClose={onClose}
      title="Edit shift"
      statusChoice
      pickDate
      // Keep the current person choosable even if they're outside the visible staff list
      people={[...(employees ?? []), ...(shift?.user && !employees?.some((e) => e.id === shift.userId) ? [shift.user] : [])]}
      stores={storeOptions(locations)}
      roles={roles}
      selfKey={shift?.id}
      initial={
        shift
          ? {
              date: shift.date.slice(0, 10),
              startTime: shift.startTime,
              endTime: shift.endTime,
              userId: shift.userId || "",
              location: shift.location || "",
              notes: shift.notes || "",
              categoryId: shift.categoryId || "",
              status: shift.status,
            }
          : {}
      }
      submitting={updateShift.isPending}
      onSubmit={(v) =>
        updateShift.mutate(
          {
            id: shift!.id,
            data: { date: v.date || undefined, startTime: v.startTime, endTime: v.endTime, userId: v.userId || null, location: v.location, notes: v.notes, ...(roles?.length ? { categoryId: v.categoryId || null } : {}), status: v.status },
          },
          { onSuccess: onClose },
        )
      }
      onDelete={async () => {
        const s = shift!;
        const who = s.user ? `${s.user.firstName}'s` : "This open";
        const ok = await confirmAction({
          title: "Delete this shift?",
          body: `${who} ${s.startTime}–${s.endTime} shift on ${new Date(s.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} will be removed from the rota.`,
          confirmLabel: "Delete shift",
        });
        if (!ok) return;
        deleteShift.mutate(s.id);
        onClose();
      }}
    />
  );
}
