import { useMemo, useState } from "react";
import { AlertCircle, MapPin, Megaphone, Pencil } from "lucide-react";
import { TopBar } from "../../components/layout/TopBar";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { Card } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { CardSkeleton } from "../../components/ui/Skeleton";
import { toast } from "../../components/ui/Toast";
import { ShiftSheet } from "../../components/shifts/ShiftSheet";
import { StorePicker } from "../../components/layout/StorePicker";
import { useStoreView } from "../../hooks/useStoreView";
import { confirmAction } from "../../lib/confirm";
import { useShiftsToCover } from "../../hooks/useDashboard";
import { useUpdateShift, useDeleteShift } from "../../hooks/useRotas";
import { useRequestCover } from "../../hooks/useShifts";
import { useUsers } from "../../hooks/useUsers";
import { useLocations } from "../../hooks/useLocations";
import { useDayAvailability } from "../../hooks/useAvailability";
import { useRoles } from "../../hooks/useRoles";
import { canDo } from "../../lib/roles";
import type { JobRole } from "../../types";
import { usePermissions } from "../../hooks/usePermissions";
import { formatDay } from "../../lib/dateUtils";
import { formatDuration, shiftHours } from "../../lib/time";
import type { ShiftToCover } from "../../api/dashboard.api";
import type { Location, User } from "../../types";
import { STAFF_ROLES } from "../../types";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneCover } from "../../phone/Cover";

export function storeOf(shift: ShiftToCover) {
  return shift.location ?? shift.rota.location?.name ?? null;
}

// People who can work at the shift's store: based there or also working there
export function staffFor(people: User[], locations: Location[] | undefined, store: string | null) {
  const id = locations?.find((l) => l.name === store)?.id;
  return people.filter((p) => p.active !== false && (!id || p.locationId === id || p.workStores?.some((w) => w.locationId === id)));
}

function ShiftsToCoverPageDesktop() {
  const { data: allShifts, isLoading } = useShiftsToCover();
  // Only the sidebar's store (shifts with no store show everywhere)
  const { inScopeName } = useStoreView("cover");
  const shifts = allShifts?.filter((s) => inScopeName(storeOf(s)));
  const { data: employees } = useUsers(STAFF_ROLES);
  const { data: locations } = useLocations();
  const updateShift = useUpdateShift();
  const deleteShift = useDeleteShift();
  const requestCover = useRequestCover();
  const { canEditStore, storeOptions, isManager } = usePermissions();
  const { data: roles } = useRoles(isManager);
  const [editingShift, setEditingShift] = useState<ShiftToCover | null>(null);

  // One tap fills it; Undo puts it back to open
  const assign = (shift: ShiftToCover, person: User) => {
    updateShift.mutate(
      { id: shift.id, data: { userId: person.id, status: "ASSIGNED" } },
      {
        onSuccess: () =>
          toast(`${person.firstName} is on ${shift.startTime}–${shift.endTime}`, "success", {
            action: { label: "Undo", onClick: () => updateShift.mutate({ id: shift.id, data: { userId: null, status: "AVAILABLE" } }) },
          }),
      },
    );
  };

  const count = shifts?.length || 0;
  const editingPeople = useMemo(
    () => (editingShift ? staffFor(employees ?? [], locations, storeOf(editingShift)) : []),
    [editingShift, employees, locations],
  );

  return (
    <>
      <TopBar
        title="Shifts to cover"
        subtitle={isLoading ? undefined : count ? `${count} open shift${count !== 1 ? "s" : ""} need someone` : "Every shift has someone"}
        actions={<StorePicker screen="cover" />}
      />
      <div className="max-w-[880px] px-4 pb-10 pt-3 md:px-8 md:pt-0">
        {isLoading ? (
          <CardSkeleton rows={4} />
        ) : !shifts?.length ? (
          <Card>
            <EmptyState icon={AlertCircle} title="No shifts to cover" description="All shifts are covered right now." />
          </Card>
        ) : (
          <Card padding={false} className="divide-y divide-line-soft overflow-hidden">
            {shifts.map((shift) => (
              <CoverRow
                key={shift.id}
                shift={shift}
                role={roles?.find((r) => r.id === shift.categoryId)}
                people={staffFor(employees ?? [], locations, storeOf(shift))}
                editable={canEditStore(storeOf(shift))}
                onAssign={(p) => assign(shift, p)}
                onOpen={() => setEditingShift(shift)}
                onRequestCover={() => requestCover.mutate(shift.id)}
                requesting={requestCover.isPending}
              />
            ))}
          </Card>
        )}
      </div>

      <ShiftSheet
        open={!!editingShift}
        onClose={() => setEditingShift(null)}
        title="Fill or edit this shift"
        pickDate
        statusChoice
        people={editingPeople}
        stores={storeOptions(locations)}
        roles={roles}
        selfKey={editingShift?.id}
        initial={
          editingShift
            ? {
                date: editingShift.date.slice(0, 10),
                startTime: editingShift.startTime,
                endTime: editingShift.endTime,
                userId: "",
                location: editingShift.location || "",
                notes: editingShift.notes || "",
                categoryId: editingShift.categoryId || "",
                status: "AVAILABLE",
              }
            : {}
        }
        submitting={updateShift.isPending}
        submitLabel={(v) => (v.userId ? "Assign shift" : "Save")}
        onSubmit={(v) =>
          updateShift.mutate(
            {
              id: editingShift!.id,
              data: { date: v.date || undefined, startTime: v.startTime, endTime: v.endTime, userId: v.userId || null, location: v.location, notes: v.notes, ...(roles?.length ? { categoryId: v.categoryId || null } : {}), status: v.status },
            },
            { onSuccess: () => setEditingShift(null) },
          )
        }
        onDelete={async () => {
          const s = editingShift!;
          const ok = await confirmAction({
            title: "Delete this open shift?",
            body: `${s.startTime}–${s.endTime} on ${new Date(s.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} will be removed from the rota.`,
            confirmLabel: "Delete shift",
          });
          if (!ok) return;
          deleteShift.mutate(s.id);
          setEditingShift(null);
        }}
      />
    </>
  );
}

interface CoverRowProps {
  shift: ShiftToCover;
  role?: JobRole;
  people: User[];
  editable: boolean;
  onAssign: (p: User) => void;
  onOpen: () => void;
  onRequestCover: () => void;
  requesting: boolean;
}

// One open shift, with the people who are free for it
function CoverRow({ shift, role, people, editable, onAssign, onOpen, onRequestCover, requesting }: CoverRowProps) {
  const date = shift.date.slice(0, 10);
  const availability = useDayAvailability(date, { enabled: editable });
  const free = editable && availability.ready ? people.filter((p) => availability(p.id, shift, shift.id).tone === "ok") : [];
  // People who do its role first
  if (role) free.sort((a, b) => Number(canDo(b, role.id)) - Number(canDo(a, role.id)));
  const d = new Date(shift.date);
  const store = storeOf(shift);
  const shown = free.slice(0, 4);

  return (
    <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="tnum flex w-11 flex-shrink-0 flex-col items-center rounded-[10px] bg-warn-soft py-1 text-warn-ink">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em]">{formatDay(shift.date)}</span>
            <span className="text-[17px] font-semibold leading-5">{d.getDate()}</span>
          </div>
          <div className="min-w-0">
            <div className="tnum text-[15px] font-semibold">
              {shift.startTime} – {shift.endTime}
              <span className="ml-2 text-[13px] font-normal text-fg-3">{formatDuration(shiftHours(shift.startTime, shift.endTime))}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 text-[13px] text-fg-3">
              <span>{d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>
              {store && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {store}
                </span>
              )}
              {role && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: role.color }} />
                  {role.name}
                </span>
              )}
              {shift.rota.name && <span>{shift.rota.name}</span>}
            </div>
          </div>
        </div>
        {editable && (
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button variant="secondary" size="sm" onClick={onOpen}>
              <Pencil className="h-4 w-4" /> Fill or edit
            </Button>
            <Button size="sm" variant="dark" onClick={onRequestCover} disabled={requesting}>
              <Megaphone className="h-4 w-4" /> Ask the team
            </Button>
          </div>
        )}
      </div>
      {editable && availability.ready && (
        <div className="flex flex-wrap items-center gap-1.5 sm:pl-14">
          {shown.length ? (
            <>
              <span className="mr-1 text-[12px] font-medium text-fg-3">Free:</span>
              {shown.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onAssign(p)}
                  title={`Give this shift to ${p.firstName} ${p.lastName}`}
                  className="group inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong bg-white pl-1 pr-3 text-[13px] font-medium transition-colors hover:border-iris hover:bg-iris-soft hover:text-iris-ink"
                >
                  <Avatar userId={p.id} firstName={p.firstName} lastName={p.lastName} size="xs" />
                  {p.firstName} {p.lastName[0]}.
                  <span className="hidden text-iris sm:group-hover:inline">· Assign</span>
                </button>
              ))}
              {free.length > shown.length && (
                <button type="button" onClick={onOpen} className="h-8 rounded-full px-2.5 text-[13px] font-medium text-fg-2 hover:bg-line-soft">
                  +{free.length - shown.length} more
                </button>
              )}
            </>
          ) : (
            <span className="text-[12px] text-fg-3">No one at {store ?? `the ${term.store}`} is free then. Ask the team in case someone can help.</span>
          )}
        </div>
      )}
    </div>
  );
}

// Phones get their own layout of this screen (src/phone); the desktop one above is unchanged
export function ShiftsToCoverPage() {
  const isDesktop = useIsDesktop();
  return isDesktop ? <ShiftsToCoverPageDesktop /> : <PhoneCover />;
}
