import { useState } from "react";
import { useForm } from "react-hook-form";
import { TopBar } from "../../components/layout/TopBar";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Modal } from "../../components/ui/Modal";
import { Spinner } from "../../components/ui/Spinner";
import { EmptyState } from "../../components/ui/EmptyState";
import { useShiftsToCover } from "../../hooks/useDashboard";
import { useUpdateShift, useDeleteShift } from "../../hooks/useRotas";
import { useRequestCover } from "../../hooks/useShifts";
import { useUsers } from "../../hooks/useUsers";
import { useLocations } from "../../hooks/useLocations";
import { formatDate, formatDay } from "../../lib/dateUtils";
import { AlertCircle, MapPin, Trash2, Megaphone, UserPlus } from "lucide-react";
import { Card } from "../../components/ui/Card";
import type { ShiftToCover } from "../../api/dashboard.api";
import type { ShiftStatus } from "../../types";
import { usePermissions } from "../../hooks/usePermissions";
import { STAFF_ROLES } from "../../types";
import { ShiftTemplatePicker } from "../../components/shifts/ShiftTemplatePicker";
import { applyShiftTemplate } from "../../lib/shiftTemplates";

function storeOf(shift: ShiftToCover) {
  return shift.location ?? shift.rota.location?.name ?? null;
}

const ALL_STATUSES: { value: ShiftStatus; label: string }[] = [
  { value: "ASSIGNED", label: "Assigned" },
  { value: "ADDITIONAL", label: "Additional" },
  { value: "AVAILABLE", label: "Available" },
];

interface ShiftEditForm {
  startTime: string;
  endTime: string;
  userId: string;
  location: string;
  notes: string;
  status: ShiftStatus;
}

export function ShiftsToCoverPage() {
  const { data: shifts, isLoading } = useShiftsToCover();
  const { data: employees } = useUsers(STAFF_ROLES);
  const { data: locations } = useLocations();
  const updateShift = useUpdateShift();
  const deleteShift = useDeleteShift();
  const requestCover = useRequestCover();
  const { canEditStore, storeOptions } = usePermissions();
  const [editingShift, setEditingShift] = useState<ShiftToCover | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const shiftForm = useForm<ShiftEditForm>();

  const handleEdit = (shift: ShiftToCover) => {
    setEditingShift(shift);
    setShowAdvanced(false);
    shiftForm.reset({
      startTime: shift.startTime,
      endTime: shift.endTime,
      userId: "",
      location: shift.location || "",
      notes: "",
      status: "AVAILABLE",
    });
  };

  const onSaveShift = (data: ShiftEditForm) => {
    if (!editingShift) return;
    updateShift.mutate(
      { id: editingShift.id, data: { ...data, userId: data.userId || null, status: data.status } },
      { onSuccess: () => setEditingShift(null) },
    );
  };

  const employeeOptions = [
    { value: "", label: "Unassigned" },
    ...(employees?.map((e) => ({
      value: e.id,
      label: `${e.firstName} ${e.lastName}${e.location ? ` (${e.location.name})` : ""}`,
    })) || []),
  ];

  // Shifts can only be moved to stores this person can change
  const locationSelectOptions = storeOptions(locations);

  const count = shifts?.length || 0;

  return (
    <>
      <TopBar title="Shifts to cover" subtitle={isLoading ? undefined : count ? `${count} open shift${count !== 1 ? "s" : ""} need someone` : "Every shift has someone"} />
      <div className="max-w-[880px] px-4 pb-10 pt-3 md:px-8 md:pt-0">
        {isLoading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : !shifts?.length ? (
          <Card>
            <EmptyState icon={AlertCircle} title="No shifts to cover" description="All shifts are covered right now." />
          </Card>
        ) : (
          <Card padding={false} className="divide-y divide-line-soft overflow-hidden">
            {shifts.map((shift) => {
              const d = new Date(shift.date);
              const editable = canEditStore(storeOf(shift));
              return (
                <div key={shift.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="tnum flex w-11 flex-shrink-0 flex-col items-center rounded-[10px] bg-warn-soft py-1 text-warn-ink">
                      <span className="text-[11px] font-semibold uppercase tracking-[0.04em]">{formatDay(shift.date)}</span>
                      <span className="text-[17px] font-semibold leading-5">{d.getDate()}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="tnum text-[15px] font-semibold">{shift.startTime} – {shift.endTime}</div>
                      <div className="flex flex-wrap items-center gap-x-3 text-[13px] text-fg-3">
                        <span>{formatDate(shift.date)}</span>
                        {storeOf(shift) && (
                          <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{storeOf(shift)}</span>
                        )}
                        {shift.rota.name && <span>{shift.rota.name}</span>}
                      </div>
                    </div>
                  </div>
                  {editable && (
                    <div className="grid grid-cols-2 gap-2 sm:flex">
                      <Button variant="secondary" size="sm" onClick={() => handleEdit(shift)}>
                        <UserPlus className="h-4 w-4" /> Assign
                      </Button>
                      <Button size="sm" onClick={() => requestCover.mutate(shift.id)} disabled={requestCover.isPending}>
                        <Megaphone className="h-4 w-4" /> Request cover
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </Card>
        )}
      </div>

      <Modal open={!!editingShift} onClose={() => setEditingShift(null)} title="Assign or edit shift">
        <form onSubmit={shiftForm.handleSubmit(onSaveShift)} className="flex flex-col gap-4">
          <ShiftTemplatePicker
            store={shiftForm.watch("location")}
            selected={{ startTime: shiftForm.watch("startTime"), endTime: shiftForm.watch("endTime") }}
            onPick={(t) => applyShiftTemplate(t, (field, value) => shiftForm.setValue(field, value))}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input id="startTime" label="Start" type="time" {...shiftForm.register("startTime", { required: true })} />
            <Input id="endTime" label="End" type="time" {...shiftForm.register("endTime", { required: true })} />
          </div>
          <Select id="userId" label="Assign to" options={employeeOptions} {...shiftForm.register("userId")} />
          <Select
            id="location"
            label="Location"
            options={locationSelectOptions}
            {...shiftForm.register("location")}
          />
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="text-[13px] font-medium text-iris hover:text-iris-hover"
            >
              {showAdvanced ? "Hide status" : "Change status"}
            </button>
            {showAdvanced && (
              <div className="mt-3">
                <Select
                  id="status"
                  label="Status"
                  options={ALL_STATUSES}
                  {...shiftForm.register("status")}
                />
              </div>
            )}
          </div>
          <div className="flex justify-between border-t border-gray-200 pt-4 -mx-[22px] px-[22px] -mb-[22px] pb-4">
            <Button
              variant="danger-ghost"
              type="button"
              className="-ml-2 px-2"
              onClick={() => {
                deleteShift.mutate(editingShift!.id);
                setEditingShift(null);
              }}
            >
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
            <div className="flex gap-2.5">
              <Button variant="secondary" type="button" onClick={() => setEditingShift(null)}>Cancel</Button>
              <Button type="submit" loading={updateShift.isPending}>Save</Button>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
}
