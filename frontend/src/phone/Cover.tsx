import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ChevronRight, Megaphone } from "lucide-react";
import { PhonePage, BarButton, Group, Row, PhoneEmpty, PhoneLoading, DateBlock, Pill, BigButton } from "./ui";
import { SwipeRow } from "./SwipeRow";
import { Avatar } from "../components/ui/Avatar";
import { toast } from "../components/ui/Toast";
import { ShiftSheet } from "../components/shifts/ShiftSheet";
import { StorePicker } from "../components/layout/StorePicker";
import { storeOf, staffFor } from "../pages/manager/ShiftsToCoverPage";
import { useStoreView } from "../hooks/useStoreView";
import { useShiftsToCover } from "../hooks/useDashboard";
import { useUpdateShift, useDeleteShift } from "../hooks/useRotas";
import { useRequestCover } from "../hooks/useShifts";
import { useUsers } from "../hooks/useUsers";
import { useLocations } from "../hooks/useLocations";
import { useDayAvailability } from "../hooks/useAvailability";
import { useRoles } from "../hooks/useRoles";
import { usePermissions } from "../hooks/usePermissions";
import { confirmAction } from "../lib/confirm";
import { formatDuration, shiftHours } from "../lib/time";
import { STAFF_ROLES, type User } from "../types";
import type { ShiftToCover } from "../api/dashboard.api";
import { term } from "../lib/terms";

// Open shifts that need someone; each opens to see who's free and give it to them
export function PhoneCover() {
  const { data: allShifts, isLoading } = useShiftsToCover();
  const { inScopeName } = useStoreView("cover");
  const shifts = allShifts?.filter((s) => inScopeName(storeOf(s)));
  const requestCover = useRequestCover();
  const { canEditStore } = usePermissions();
  const count = shifts?.length ?? 0;

  return (
    <PhonePage
      title="Shifts to cover"
      subtitle={isLoading ? undefined : count ? `${count} open shift${count !== 1 ? "s" : ""} need someone` : "Every shift has someone"}
      header={<StorePicker screen="cover" className="self-start" />}
    >
      {isLoading ? (
        <PhoneLoading rows={4} />
      ) : !count ? (
        <PhoneEmpty icon={AlertCircle} title="No shifts to cover">
          All shifts are covered right now.
        </PhoneEmpty>
      ) : (
        <>
          <div className="divide-y divide-line-soft overflow-hidden rounded-card bg-white">
            {shifts!.map((s) => (
              <SwipeRow
                key={s.id}
                trailing={canEditStore(storeOf(s)) ? { label: "Ask team", icon: Megaphone, tone: "iris", onAction: () => requestCover.mutate(s.id) } : undefined}
              >
                <CoverListRow shift={s} />
              </SwipeRow>
            ))}
          </div>
          <p className="px-4 pt-2 text-[13px] text-fg-3">Swipe left to ask the team to pick one up.</p>
        </>
      )}
    </PhonePage>
  );
}

function CoverListRow({ shift }: { shift: ShiftToCover }) {
  const store = storeOf(shift);
  return (
    <Link to={`/manager/shifts-to-cover/${shift.id}`} className="flex items-center gap-3 bg-white px-4 py-3 active:bg-line-soft">
      <DateBlock date={new Date(shift.date)} tone="warn" />
      <span className="min-w-0 flex-1">
        <span className="tnum block text-[17px] font-semibold">
          {shift.startTime} – {shift.endTime}
        </span>
        <span className="block truncate text-[13px] text-fg-3">{[formatDuration(shiftHours(shift.startTime, shift.endTime)), store, shift.rota.name].filter(Boolean).join(" · ")}</span>
      </span>
      <ChevronRight className="h-[18px] w-[18px] flex-shrink-0 text-fg-3/70" strokeWidth={2.2} />
    </Link>
  );
}

// One open shift: who's free for it (tap Give), who isn't and why, and asking the whole team
export function PhoneCoverShift() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: allShifts, isLoading } = useShiftsToCover();
  const shift = allShifts?.find((s) => s.id === id);
  const { data: employees } = useUsers(STAFF_ROLES);
  const { data: locations } = useLocations();
  const updateShift = useUpdateShift();
  const deleteShift = useDeleteShift();
  const requestCover = useRequestCover();
  const { canEditStore, storeOptions, isManager } = usePermissions();
  const { data: roles } = useRoles(isManager);
  const [editing, setEditing] = useState(false);
  const date = shift?.date.slice(0, 10);
  const editable = !!shift && canEditStore(storeOf(shift));
  const availability = useDayAvailability(date, { enabled: editable });
  const back = { to: "/manager/shifts-to-cover", label: "Cover" };

  const people = useMemo(() => (shift ? staffFor(employees ?? [], locations, storeOf(shift)) : []), [shift, employees, locations]);
  const rated = useMemo(() => {
    if (!shift || !availability.ready) return [];
    const order = { ok: 0, warn: 1, bad: 2 } as const;
    return people
      .map((p) => ({ p, a: availability(p.id, shift, shift.id) }))
      .sort((x, y) => order[x.a.tone] - order[y.a.tone] || x.p.firstName.localeCompare(y.p.firstName));
  }, [people, availability, shift]);

  if (isLoading) {
    return (
      <PhonePage title="Open shift" large={false} back={back}>
        <PhoneLoading rows={4} />
      </PhonePage>
    );
  }
  if (!shift) {
    return (
      <PhonePage title="Open shift" large={false} back={back}>
        <PhoneEmpty icon={AlertCircle} title="Already covered">
          Someone has this shift now, or it's been removed.
        </PhoneEmpty>
      </PhonePage>
    );
  }

  const store = storeOf(shift);
  const give = (person: User) => {
    updateShift.mutate(
      { id: shift.id, data: { userId: person.id, status: "ASSIGNED" } },
      {
        onSuccess: () => {
          toast(`${person.firstName} is on ${shift.startTime}–${shift.endTime}`, "success", {
            action: { label: "Undo", onClick: () => updateShift.mutate({ id: shift.id, data: { userId: null, status: "AVAILABLE" } }) },
          });
          navigate(-1);
        },
      },
    );
  };
  const free = rated.filter((r) => r.a.tone === "ok");
  const others = rated.filter((r) => r.a.tone !== "ok");

  return (
    <PhonePage
      title="Open shift"
      large={false}
      back={back}
      right={editable ? <BarButton onClick={() => setEditing(true)}>Edit</BarButton> : undefined}
      bottom={
        editable ? (
          <BigButton tone="dark" loading={requestCover.isPending} onClick={() => requestCover.mutate(shift.id)}>
            <Megaphone className="h-[18px] w-[18px]" /> Ask the team
          </BigButton>
        ) : undefined
      }
    >
      <div className="px-1 pb-5 pt-1">
        <p className="text-[15px] font-medium text-fg-3">{new Date(shift.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</p>
        <p className="tnum text-[40px] font-bold leading-[46px] tracking-[-0.03em]">
          {shift.startTime} – {shift.endTime}
        </p>
        <p className="text-[15px] text-fg-3">{[formatDuration(shiftHours(shift.startTime, shift.endTime)), roles?.find((r) => r.id === shift.categoryId)?.name, store, shift.rota.name].filter(Boolean).join(" · ")}</p>
        {shift.notes && <p className="mt-3 rounded-card bg-white px-4 py-3 text-[15px] text-fg-2">{shift.notes}</p>}
      </div>

      {editable &&
        (!availability.ready ? (
          <PhoneLoading rows={3} />
        ) : (
          <>
            <Group header="Free then" footer={free.length ? undefined : `No one at ${store ?? `the ${term.store}`} is free then. Ask the team in case someone can help.`}>
              {free.map(({ p }) => (
                <PersonRow key={p.id} person={p} action={<GiveButton onClick={() => give(p)} disabled={updateShift.isPending} />} />
              ))}
              {!free.length && <Row title="No one free" />}
            </Group>
            {others.length > 0 && (
              <Group header="Not free">
                {others.map(({ p, a }) => (
                  <PersonRow
                    key={p.id}
                    person={p}
                    note={<Pill tone={a.tone === "bad" ? "bad" : "warn"}>{a.label}</Pill>}
                    action={!a.blocked ? <GiveButton onClick={() => give(p)} disabled={updateShift.isPending} plain /> : undefined}
                  />
                ))}
              </Group>
            )}
          </>
        ))}

      <ShiftSheet
        open={editing}
        onClose={() => setEditing(false)}
        title="Edit open shift"
        pickDate
        statusChoice
        people={people}
        stores={storeOptions(locations)}
        roles={roles}
        selfKey={shift.id}
        initial={{
          date: shift.date.slice(0, 10),
          startTime: shift.startTime,
          endTime: shift.endTime,
          userId: "",
          location: shift.location || "",
          notes: shift.notes || "",
          categoryId: shift.categoryId || "",
          status: "AVAILABLE",
        }}
        submitting={updateShift.isPending}
        submitLabel={(v) => (v.userId ? "Assign shift" : "Save")}
        onSubmit={(v) =>
          updateShift.mutate(
            {
              id: shift.id,
              data: { date: v.date || undefined, startTime: v.startTime, endTime: v.endTime, userId: v.userId || null, location: v.location, notes: v.notes, ...(roles?.length ? { categoryId: v.categoryId || null } : {}), status: v.status },
            },
            {
              onSuccess: () => {
                setEditing(false);
                if (v.userId) navigate(-1);
              },
            },
          )
        }
        onDelete={async () => {
          const ok = await confirmAction({
            title: "Delete this open shift?",
            body: `${shift.startTime}–${shift.endTime} on ${new Date(shift.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} will be removed from the rota.`,
            confirmLabel: "Delete shift",
          });
          if (!ok) return;
          deleteShift.mutate(shift.id);
          setEditing(false);
          navigate(-1);
        }}
      />
    </PhonePage>
  );
}

function PersonRow({ person, note, action }: { person: User; note?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex min-h-[56px] items-center gap-3 px-4 py-2">
      <Avatar userId={person.id} firstName={person.firstName} lastName={person.lastName} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px]">
          {person.firstName} {person.lastName}
        </span>
        {note && <span className="mt-0.5 block">{note}</span>}
      </span>
      {action}
    </div>
  );
}

function GiveButton({ onClick, disabled, plain }: { onClick: () => void; disabled?: boolean; plain?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={plain ? "h-8 rounded-full bg-line-soft px-3.5 text-[14px] font-semibold text-fg-2 disabled:opacity-50" : "h-8 rounded-full bg-iris px-3.5 text-[14px] font-semibold text-white disabled:opacity-50"}
    >
      Give
    </button>
  );
}
